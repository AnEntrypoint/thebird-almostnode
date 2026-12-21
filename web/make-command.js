import { existsSync, readdirSync, readFileSync, statSync, unlinkSync } from './shims/fs.js';
import { posix } from 'gm-lib';
import { MERGED_VARIABLE } from './shell-order.js';

const VERSION = '4.3';
const MAKEFILES = ['GNUmakefile', 'makefile', 'Makefile'];
const DEFAULT_VARIABLES = { SHELL: '/bin/sh', MAKE: 'make', MAKE_VERSION: VERSION, CC: 'cc', CXX: 'g++', CPP: '$(CC) -E', AR: 'ar', ARFLAGS: 'rv', AS: 'as', LD: 'ld', RM: 'rm -f', YACC: 'yacc', LEX: 'lex', '.RECIPEPREFIX': '', '.SHELLFLAGS': '-c' };
const VALUE_OPTIONS = { f: 'file', C: 'directory', j: 'jobs', l: 'load', o: 'old', W: 'new', I: 'include' };
const LONG_OPTIONS = {
  '--file': 'f', '--makefile': 'f', '--directory': 'C', '--jobs': 'j', '--load-average': 'l', '--old-file': 'o', '--assume-old': 'o', '--new-file': 'W', '--assume-new': 'W', '--what-if': 'W', '--include-dir': 'I',
  '--dry-run': 'n', '--just-print': 'n', '--recon': 'n', '--silent': 's', '--quiet': 's', '--keep-going': 'k', '--ignore-errors': 'i', '--always-make': 'B', '--question': 'q', '--environment-overrides': 'e', '--no-builtin-rules': 'r', '--no-builtin-variables': 'R', '--print-directory': 'w', '--touch': 't',
};
const FLAG_LETTERS = new Set(['n', 's', 'k', 'i', 'B', 'q', 'e', 'r', 'R', 'w', 't', 'S']);
const ASSIGNMENT = /^(.*?)\s*(::=|:::=|:=|\?=|\+=|!=|=)\s*([^]*)$/;
const SPECIAL_TARGETS = new Set(['.PHONY', '.SUFFIXES', '.DEFAULT', '.PRECIOUS', '.INTERMEDIATE', '.SECONDARY', '.SECONDEXPANSION', '.DELETE_ON_ERROR', '.IGNORE', '.LOW_RESOLUTION_TIME', '.SILENT', '.EXPORT_ALL_VARIABLES', '.NOTPARALLEL', '.ONESHELL', '.POSIX', '.NOTINTERMEDIATE', '.WAIT']);

class MakeStop extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.exitCode = exitCode;
  }
}

const words = (text) => text.split(/\s+/).filter(Boolean);

const findClosing = (text, at, open, close) => {
  let depth = 0;
  for (let index = at; index < text.length; index++) {
    if (text[index] === open) depth++;
    else if (text[index] === close) {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
};

const topLevelIndex = (text, predicate) => {
  let depth = 0;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === '$' && (text[at + 1] === '(' || text[at + 1] === '{')) {
      const close = findClosing(text, at + 1, text[at + 1], text[at + 1] === '(' ? ')' : '}');
      if (close === -1) return -1;
      at = close;
      continue;
    }
    if (char === '(' || char === '{') depth++;
    else if (char === ')' || char === '}') depth--;
    else if (depth === 0 && predicate(char, at)) return at;
  }
  return -1;
};

const splitArgs = (text, limit = Infinity) => {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === '(' || char === '{') depth++;
    else if (char === ')' || char === '}') depth--;
    else if (char === ',' && depth === 0 && parts.length < limit - 1) {
      parts.push(text.slice(start, at));
      start = at + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
};

const patternRegex = (pattern) => {
  const at = pattern.indexOf('%');
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return at === -1 ? new RegExp(`^${escape(pattern)}$`) : new RegExp(`^${escape(pattern.slice(0, at))}([^]*)${escape(pattern.slice(at + 1))}$`);
};

const stemOf = (pattern, word) => {
  const match = patternRegex(pattern).exec(word);
  if (!match) return null;
  return pattern.includes('%') ? match[1] : '';
};

const patsubst = (pattern, replacement, word) => {
  const stem = stemOf(pattern, word);
  if (stem === null) return word;
  return replacement.includes('%') ? replacement.replace('%', stem) : replacement;
};

const globSegment = (segment) => new RegExp(`^${segment.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\[!/g, '[^')}$`);

const glob = (pattern, cwd) => {
  if (!/[*?[]/.test(pattern)) return existsSync(posix.resolve(cwd, pattern)) ? [pattern] : [];
  const absolute = pattern.startsWith('/');
  const segments = pattern.split('/').filter((segment, at) => segment !== '' || at === 0);
  let found = [absolute ? '/' : ''];
  for (const segment of segments) {
    if (segment === '') continue;
    const next = [];
    for (const base of found) {
      const directory = posix.resolve(cwd, base || '.');
      if (!/[*?[]/.test(segment)) {
        const candidate = base ? posix.join(base, segment) : segment;
        if (existsSync(posix.resolve(cwd, candidate))) next.push(candidate);
        continue;
      }
      let entries = [];
      try {
        entries = readdirSync(directory);
      } catch {
        entries = [];
      }
      const regex = globSegment(segment);
      for (const entry of entries) {
        if (entry.startsWith('.') && !segment.startsWith('.')) continue;
        if (regex.test(entry)) next.push(base ? posix.join(base, entry) : entry);
      }
    }
    found = next;
  }
  return found.sort();
};

const modified = (path) => {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return null;
  }
};


const parseArgs = (argv) => {
  const options = { files: [], directories: [], flags: new Set(), goals: [], overrides: [], inherited: [], printDirectory: null, help: false, version: false };
  for (let at = 0; at < argv.length; at++) {
    const arg = argv[at];
    if (arg === '--') {
      options.goals.push(...argv.slice(at + 1));
      break;
    }
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--version' || arg === '-v') options.version = true;
    else if (arg === '--no-print-directory') options.printDirectory = false;
    else if (arg.startsWith('--')) {
      const [name, inline] = arg.split(/=(.*)/s);
      const letter = LONG_OPTIONS[name];
      if (!letter) throw new MakeStop(`make: unrecognized option '${arg}'\n${USAGE_HINT}`);
      if (VALUE_OPTIONS[letter]) {
        const value = inline ?? argv[++at];
        if (value === undefined) throw new MakeStop(`make: option '${name}' requires an argument\n${USAGE_HINT}`);
        apply(options, letter, value);
      } else apply(options, letter);
    } else if (arg.startsWith('-') && arg.length > 1) {
      for (let index = 1; index < arg.length; index++) {
        const letter = arg[index];
        if (VALUE_OPTIONS[letter]) {
          const rest = arg.slice(index + 1);
          const value = rest !== '' ? rest : letter === 'j' && !/^\d/.test(argv[at + 1] ?? '') ? '' : argv[++at];
          if (value === undefined) throw new MakeStop(`make: option requires an argument -- '${letter}'\n${USAGE_HINT}`);
          apply(options, letter, value);
          break;
        }
        if (!FLAG_LETTERS.has(letter)) throw new MakeStop(`make: invalid option -- '${letter}'\n${USAGE_HINT}`);
        apply(options, letter);
      }
    } else if (/^[^=\s]+?\s*(?::{1,3}=|[?+!]?=)/.test(arg)) options.overrides.push(arg);
    else options.goals.push(arg);
  }
  return options;
};

const FLAG_ORDER = 'BeiknqrRsSt';
const overrideName = (text) => /^[^:+?!=\s]+/.exec(text)?.[0];

const makeflagsText = (options, flags) => {
  const letters = [...FLAG_ORDER].filter((letter) => flags.has(letter)).join('');
  const long = options.printDirectory === false ? ['--no-print-directory'] : [];
  const overrides = [...options.overrides, ...options.inherited];
  return [letters, ...long, ...(overrides.length ? ['--', ...overrides] : [])].filter(Boolean).join(' ');
};

const applyMakeflags = (options, text, { inherit = true } = {}) => {
  const parts = words(text ?? '');
  const split = parts.indexOf('--');
  if (split !== -1 && inherit) options.inherited.push(...parts.slice(split + 1));
  const head = inherit && split !== -1 ? parts.slice(0, split) : parts.filter((word) => word !== '--' && !word.includes('='));
  head.forEach((word, at) => {
    if (word === '--no-print-directory') options.printDirectory = false;
    else if (word === '--print-directory' || word === '-w') options.printDirectory = true;
    else if (word.startsWith('--')) {
      const letter = LONG_OPTIONS[word.split('=')[0]];
      if (letter && FLAG_LETTERS.has(letter)) options.flags.add(letter);
    } else if (at === 0 || word.startsWith('-')) {
      for (const letter of word.replace(/^-/, '')) if (FLAG_LETTERS.has(letter) && letter !== 'w') options.flags.add(letter);
    }
  });
};

const USAGE_HINT = "Usage: make [options] [target] ...\nThis program built for x86_64-pc-linux-gnu\n";

const apply = (options, letter, value) => {
  if (letter === 'f') options.files.push(value);
  else if (letter === 'C') options.directories.push(value);
  else if (letter === 'w') options.printDirectory = true;
  else if (VALUE_OPTIONS[letter]) return;
  else options.flags.add(letter);
};

const HELP = `Usage: make [options] [target] ...
Options:
  -B, --always-make           Unconditionally make all targets.
  -C DIRECTORY, --directory=DIRECTORY
                              Change to DIRECTORY before doing anything.
  -e, --environment-overrides
                              Environment variables override makefiles.
  -f FILE, --file=FILE, --makefile=FILE
                              Read FILE as a makefile.
  -h, --help                  Print this message and exit.
  -i, --ignore-errors         Ignore errors from recipes.
  -j [N], --jobs[=N]          Accepted; recipes run one at a time in the page.
  -k, --keep-going            Keep going when some targets can't be made.
  -n, --just-print, --dry-run, --recon
                              Don't actually run any recipe; just print them.
  -q, --question              Run no recipe; exit status says if up to date.
  -s, --silent, --quiet       Don't echo recipes.
  -w, --print-directory       Print the current directory.
      --no-print-directory    Turn off -w, even if it was turned on implicitly.
  -v, --version               Print the version number of make and exit.

This program built for x86_64-pc-linux-gnu
`;

export const makeCommand = async (argv, { cwd, env = {}, exec, signal, merged = false } = {}) => {
  const out = [];
  const write = (stream, text) => {
    if (text) out.push([stream, text]);
  };
  const level = Number(env.MAKELEVEL) || 0;
  const name = level > 0 ? `make[${level}]` : 'make';
  const finish = (exitCode) => ({
    stdout: merged ? out.map(([, text]) => text).join('') : out.filter(([stream]) => stream === 'stdout').map(([, text]) => text).join(''),
    stderr: merged ? '' : out.filter(([stream]) => stream === 'stderr').map(([, text]) => text).join(''),
    exitCode,
  });
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    write('stderr', error.message);
    return finish(error.exitCode ?? 2);
  }
  const explicitPrint = options.printDirectory;
  applyMakeflags(options, env.MAKEFLAGS);
  if (explicitPrint !== null) options.printDirectory = explicitPrint;
  if (options.help) {
    write('stdout', HELP);
    return finish(0);
  }
  if (options.version) {
    write('stdout', `GNU Make ${VERSION} (in-page make, GNU make compatible)\nThis program built for x86_64-pc-linux-gnu\n`);
    return finish(0);
  }
  let directory = cwd;
  for (const step of options.directories) directory = posix.resolve(directory, step);
  if (options.directories.length && !existsSync(directory)) {
    write('stderr', `${name}: *** ${options.directories.at(-1)}: No such file or directory.  Stop.\n`);
    return finish(2);
  }
  const printDirectory = options.printDirectory ?? ((options.directories.length > 0 || level > 0) && !options.flags.has('s'));
  if (printDirectory) write('stdout', `${name}: Entering directory '${directory}'\n`);
  const maker = createMaker({ cwd: directory, env, exec, signal, options, name, level, write, merged });
  let exitCode;
  try {
    exitCode = await maker.run();
  } catch (error) {
    if (!(error instanceof MakeStop)) throw error;
    if (error.message) write('stderr', error.message.endsWith('\n') ? error.message : `${error.message}\n`);
    exitCode = error.exitCode;
  }
  if (printDirectory) write('stdout', `${name}: Leaving directory '${directory}'\n`);
  return finish(exitCode);
};

const createMaker = ({ cwd, env, exec, signal, options, name, level, write, merged }) => {
  const variables = new Map();
  const rules = new Map();
  const patternRules = [];
  const flags = options.flags;
  let defaultGoal = null;
  let location = { file: '', line: 0 };
  const makefileList = [];
  const vpathRules = [];
  const searchPath = [];
  const located = new Map();
  const nameOf = (file) => located.get(file) ?? file;
  const search = (file) => {
    if (file.startsWith('/') || existsSync(posix.resolve(cwd, file))) return file;
    const dirs = [...vpathRules.filter((entry) => stemOf(entry.pattern, file) !== null).flatMap((entry) => entry.dirs), ...searchPath];
    for (const dir of dirs) {
      const candidate = posix.join(dir, file);
      if (existsSync(posix.resolve(cwd, candidate))) return candidate;
    }
    return file;
  };

  const define = (key, value, { flavor = 'recursive', origin = 'file', exported } = {}) => {
    const previous = variables.get(key);
    if (previous && (previous.origin === 'command line' || previous.origin === 'override') && origin !== 'override' && origin !== 'command line' && origin !== 'automatic') return;
    if (previous && previous.origin === 'environment' && flags.has('e') && origin === 'file') return;
    variables.set(key, { value, flavor, origin, exported: exported ?? previous?.exported, location: { ...location } });
  };

  for (const [key, value] of Object.entries(DEFAULT_VARIABLES)) variables.set(key, { value, flavor: 'recursive', origin: 'default' });
  for (const [key, value] of Object.entries(env)) {
    if (key === 'SHELL' || key === MERGED_VARIABLE) continue;
    variables.set(key, { value, flavor: 'recursive', origin: 'environment', exported: true });
  }
  variables.set('CURDIR', { value: cwd, flavor: 'simple', origin: 'file' });
  if (options.goals.length) variables.set('MAKECMDGOALS', { value: options.goals.join(' '), flavor: 'simple', origin: 'default' });
  variables.set('MAKEFLAGS', { value: makeflagsText(options, flags), flavor: 'simple', origin: 'default' });
  variables.set('MAKELEVEL', { value: String(level), flavor: 'simple', origin: 'environment', exported: true });

  const fail = (message, where = location) => {
    throw new MakeStop(`${where.file ? `${where.file}:${where.line}: ` : `${name}: `}*** ${message}.  Stop.\n`);
  };

  const lookup = (key, context) => {
    if (context?.auto && Object.hasOwn(context.auto, key)) return { value: context.auto[key], flavor: 'simple', origin: 'automatic' };
    const auto = /^([@<^+?*|])([DF])$/.exec(key);
    if (auto && context?.auto && Object.hasOwn(context.auto, auto[1])) {
      const parts = words(context.auto[auto[1]]).map((word) => (auto[2] === 'D' ? posix.dirname(word) : posix.basename(word)));
      return { value: parts.join(' '), flavor: 'simple', origin: 'automatic' };
    }
    if (context?.targetVariables?.has(key)) return context.targetVariables.get(key);
    return variables.get(key);
  };

  const expanding = new Set();

  const valueOf = async (key, context) => {
    const found = lookup(key, context);
    if (!found) return '';
    if (found.flavor === 'simple') return found.value;
    if (expanding.has(key)) fail(`Recursive variable '${key}' references itself (eventually)`, found.location ?? location);
    expanding.add(key);
    try {
      return await expand(found.value, context);
    } finally {
      expanding.delete(key);
    }
  };

  const runShell = async (command, context) => {
    const result = await exec(command, { cwd, env: recipeEnv(context), signal });
    variables.set('.SHELLSTATUS', { value: String(result.exitCode ?? 0), flavor: 'simple', origin: 'override' });
    if (result.stderr) write('stderr', result.stderr);
    return String(result.stdout ?? '').replace(/\n+$/, '').replace(/\n/g, ' ');
  };

  const FUNCTIONS = {
    subst: async ([from, to, text], context) => (await expand(text, context)).split(await expand(from, context)).join(await expand(to, context)),
    patsubst: async ([pattern, replacement, text], context) => {
      const [from, to] = [await expand(pattern, context), await expand(replacement, context)];
      return words(await expand(text, context)).map((word) => patsubst(from.trim(), to.trim(), word)).join(' ');
    },
    strip: async ([text], context) => words(await expand(text, context)).join(' '),
    findstring: async ([find, text], context) => {
      const needle = await expand(find, context);
      return (await expand(text, context)).includes(needle) ? needle : '';
    },
    filter: async ([patterns, text], context) => {
      const list = words(await expand(patterns, context)).map(patternRegex);
      return words(await expand(text, context)).filter((word) => list.some((regex) => regex.test(word))).join(' ');
    },
    'filter-out': async ([patterns, text], context) => {
      const list = words(await expand(patterns, context)).map(patternRegex);
      return words(await expand(text, context)).filter((word) => !list.some((regex) => regex.test(word))).join(' ');
    },
    sort: async ([text], context) => [...new Set(words(await expand(text, context)))].sort().join(' '),
    word: async ([index, text], context) => {
      const number = Number((await expand(index, context)).trim());
      if (!Number.isInteger(number) || number < 1) fail(`first argument to 'word' function must be greater than 0`);
      return words(await expand(text, context))[number - 1] ?? '';
    },
    wordlist: async ([start, end, text], context) => {
      const from = Number((await expand(start, context)).trim());
      const to = Number((await expand(end, context)).trim());
      return words(await expand(text, context)).slice(from - 1, to).join(' ');
    },
    words: async ([text], context) => String(words(await expand(text, context)).length),
    firstword: async ([text], context) => words(await expand(text, context))[0] ?? '',
    lastword: async ([text], context) => words(await expand(text, context)).at(-1) ?? '',
    dir: async ([text], context) => words(await expand(text, context)).map((word) => (word.includes('/') ? word.slice(0, word.lastIndexOf('/') + 1) : './')).join(' '),
    notdir: async ([text], context) => words(await expand(text, context)).map((word) => word.slice(word.lastIndexOf('/') + 1)).join(' '),
    suffix: async ([text], context) => words(await expand(text, context)).map((word) => /(\.[^./]*)$/.exec(word)?.[1] ?? null).filter((word) => word !== null).join(' '),
    basename: async ([text], context) => words(await expand(text, context)).map((word) => word.replace(/\.[^./]*$/, '')).join(' '),
    addsuffix: async ([suffix, text], context) => {
      const tail = await expand(suffix, context);
      return words(await expand(text, context)).map((word) => `${word}${tail}`).join(' ');
    },
    addprefix: async ([prefix, text], context) => {
      const head = await expand(prefix, context);
      return words(await expand(text, context)).map((word) => `${head}${word}`).join(' ');
    },
    join: async ([first, second], context) => {
      const left = words(await expand(first, context));
      const right = words(await expand(second, context));
      return Array.from({ length: Math.max(left.length, right.length) }, (_, at) => `${left[at] ?? ''}${right[at] ?? ''}`).join(' ');
    },
    wildcard: async ([text], context) => words(await expand(text, context)).flatMap((pattern) => glob(pattern, cwd)).join(' '),
    realpath: async ([text], context) => words(await expand(text, context)).map((word) => posix.resolve(cwd, word)).filter((path) => existsSync(path)).join(' '),
    abspath: async ([text], context) => words(await expand(text, context)).map((word) => posix.resolve(cwd, word)).join(' '),
    if: async ([condition, then = '', otherwise = ''], context) => ((await expand(condition, context)).trim() !== '' ? expand(then, context) : expand(otherwise, context)),
    or: async (parts, context) => {
      for (const part of parts) {
        const value = (await expand(part, context)).trim();
        if (value !== '') return value;
      }
      return '';
    },
    and: async (parts, context) => {
      let value = '';
      for (const part of parts) {
        value = (await expand(part, context)).trim();
        if (value === '') return '';
      }
      return value;
    },
    foreach: async ([variable, list, text], context) => {
      const key = (await expand(variable, context)).trim();
      const results = [];
      const auto = { ...(context?.auto ?? {}) };
      for (const word of words(await expand(list, context))) {
        auto[key] = word;
        results.push(await expand(text, { ...context, auto }));
      }
      return results.join(' ');
    },
    call: async ([variable, ...parameters], context) => {
      const key = (await expand(variable, context)).trim();
      const auto = { ...(context?.auto ?? {}), 0: key };
      const values = [];
      for (const parameter of parameters) values.push(await expand(parameter, context));
      values.forEach((value, at) => {
        auto[String(at + 1)] = value;
      });
      for (let at = values.length + 1; at <= 9; at++) auto[String(at)] = '';
      const found = lookup(key, context);
      if (!found) return '';
      return found.flavor === 'simple' ? found.value : expand(found.value, { ...context, auto });
    },
    value: async ([variable], context) => lookup((await expand(variable, context)).trim(), context)?.value ?? '',
    origin: async ([variable], context) => lookup((await expand(variable, context)).trim(), context)?.origin ?? 'undefined',
    flavor: async ([variable], context) => {
      const found = lookup((await expand(variable, context)).trim(), context);
      return found ? found.flavor : 'undefined';
    },
    shell: async ([command], context) => runShell(await expand(command, context), context),
    error: async ([text], context) => fail(await expand(text, context)),
    warning: async ([text], context) => {
      write('stderr', `${location.file}:${location.line}: ${await expand(text, context)}\n`);
      return '';
    },
    info: async ([text], context) => {
      write('stdout', `${await expand(text, context)}\n`);
      return '';
    },
    eval: async ([text], context) => {
      await parse(await expand(text, context), location.file, location.line);
      return '';
    },
  };
  const SINGLE_ARGUMENT = new Set(['strip', 'words', 'firstword', 'lastword', 'dir', 'notdir', 'suffix', 'basename', 'wildcard', 'realpath', 'abspath', 'sort', 'shell', 'error', 'warning', 'info', 'eval', 'value', 'origin', 'flavor']);
  const ARGUMENT_COUNT = { subst: 3, patsubst: 3, findstring: 2, filter: 2, 'filter-out': 2, word: 2, wordlist: 3, addsuffix: 2, addprefix: 2, join: 2, foreach: 3, if: 3 };

  const reference = async (inner, context) => {
    const space = /^([a-z-]+)[ \t]/.exec(inner);
    if (space && Object.hasOwn(FUNCTIONS, space[1])) {
      const body = inner.slice(space[0].length);
      const parts = SINGLE_ARGUMENT.has(space[1]) ? [body] : splitArgs(body, ARGUMENT_COUNT[space[1]] ?? Infinity);
      return FUNCTIONS[space[1]](parts, context);
    }
    const colon = topLevelIndex(inner, (char) => char === ':');
    if (colon !== -1) {
      const rest = inner.slice(colon + 1);
      const equals = topLevelIndex(rest, (char) => char === '=');
      if (equals !== -1) {
        const key = (await expand(inner.slice(0, colon), context)).trim();
        const from = await expand(rest.slice(0, equals), context);
        const to = await expand(rest.slice(equals + 1), context);
        const value = await valueOf(key, context);
        const pattern = from.includes('%') ? from : `%${from}`;
        const replacement = from.includes('%') ? to : `%${to}`;
        return words(value).map((word) => patsubst(pattern, replacement, word)).join(' ');
      }
    }
    return valueOf((await expand(inner, context)).trim(), context);
  };

  const expand = async (text, context) => {
    if (!text.includes('$')) return text;
    let result = '';
    for (let at = 0; at < text.length; at++) {
      const char = text[at];
      if (char !== '$') {
        result += char;
        continue;
      }
      const next = text[at + 1];
      if (next === undefined) break;
      if (next === '$') {
        result += '$';
        at++;
      } else if (next === '(' || next === '{') {
        const close = findClosing(text, at + 1, next, next === '(' ? ')' : '}');
        if (close === -1) fail(`unterminated variable reference`);
        result += await reference(text.slice(at + 2, close), context);
        at = close;
      } else {
        result += await valueOf(next, context);
        at++;
      }
    }
    return result;
  };

  const assign = async (left, operator, right, { origin = 'file', exported, target = null } = {}) => {
    const key = (await expand(left, null)).trim();
    if (key === '') fail('empty variable name');
    const existing = target ? target.get(key) ?? lookup(key, null) : lookup(key, null);
    let entry;
    if (operator === ':=' || operator === '::=' || operator === ':::=') entry = { value: await expand(right, null), flavor: 'simple' };
    else if (operator === '=') entry = { value: right, flavor: 'recursive' };
    else if (operator === '?=') {
      if (existing && !(target && !target.has(key) && existing.origin === 'default')) return;
      entry = { value: right, flavor: 'recursive' };
    } else if (operator === '!=') entry = { value: (await runShell(await expand(right, null), null)), flavor: 'simple' };
    else if (operator === '+=') {
      if (!existing) entry = { value: right, flavor: 'recursive' };
      else if (existing.flavor === 'simple') entry = { value: `${existing.value}${existing.value && right ? ' ' : ''}${await expand(right, null)}`, flavor: 'simple' };
      else entry = { value: `${existing.value}${existing.value && right ? ' ' : ''}${right}`, flavor: 'recursive' };
    }
    if (target) {
      target.set(key, { ...entry, origin, exported });
      return;
    }
    define(key, entry.value, { flavor: entry.flavor, origin, exported });
  };

  const ruleFor = (target) => {
    if (!rules.has(target)) rules.set(target, { target, prereqs: [], orderOnly: [], blocks: [], variables: new Map(), doubleColon: false });
    return rules.get(target);
  };

  const special = (target) => SPECIAL_TARGETS.has(target);

  const conditionTrue = async (directive, text) => {
    if (directive === 'ifdef' || directive === 'ifndef') {
      const key = (await expand(text, null)).trim();
      const found = lookup(key, null);
      const defined = Boolean(found && found.value !== '');
      return directive === 'ifdef' ? defined : !defined;
    }
    let left;
    let right;
    const trimmed = text.trim();
    if (trimmed.startsWith('(')) {
      const close = findClosing(trimmed, 0, '(', ')');
      const inner = trimmed.slice(1, close === -1 ? trimmed.length : close);
      const comma = topLevelIndex(inner, (char) => char === ',');
      if (comma === -1) fail(`invalid syntax in conditional`);
      left = (await expand(inner.slice(0, comma), null)).trim();
      right = (await expand(inner.slice(comma + 1), null)).trim();
    } else {
      const quoted = /^(["'])(.*?)\1\s+(["'])(.*?)\3\s*$/.exec(trimmed);
      if (!quoted) fail(`invalid syntax in conditional`);
      left = await expand(quoted[2], null);
      right = await expand(quoted[4], null);
    }
    return directive === 'ifeq' ? left === right : left !== right;
  };

  const stripComment = (line) => {
    let out = '';
    for (let at = 0; at < line.length; at++) {
      if (line[at] === '\\' && line[at + 1] === '#') {
        out += '#';
        at++;
      } else if (line[at] === '#') break;
      else out += line[at];
    }
    return out;
  };

  const logicalLines = (text) => {
    const raw = text.replace(/\r\n/g, '\n').split('\n');
    const lines = [];
    for (let at = 0; at < raw.length; at++) {
      const start = at;
      let line = raw[at];
      const recipe = line.startsWith('\t');
      while (/(^|[^\\])(\\\\)*\\$/.test(line) && at + 1 < raw.length) {
        at++;
        line = recipe ? `${line}\n${raw[at].replace(/^\t/, '')}` : `${line.slice(0, -1).replace(/\s+$/, '')} ${raw[at].replace(/^\s+/, '')}`;
      }
      lines.push({ text: line, line: start + 1 });
    }
    return lines;
  };

  const parse = async (text, file, firstLine = 1) => {
    const conditions = [];
    let current = null;
    let definition = null;
    const active = () => conditions.every((condition) => condition.active);
    for (const { text: rawLine, line } of logicalLines(text)) {
      location = { file, line: line + firstLine - 1 };
      if (definition) {
        if (/^\s*endef\b/.test(rawLine)) {
          if (--definition.depth === 0) {
            if (active()) await assign(definition.key, definition.operator, definition.body.join('\n'), { origin: definition.origin, exported: definition.exported });
            definition = null;
            continue;
          }
        } else if (/^\s*define\b/.test(rawLine)) definition.depth++;
        definition.body.push(rawLine);
        continue;
      }
      const prefix = variables.get('.RECIPEPREFIX')?.value || '\t';
      if (rawLine.startsWith(prefix) && current) {
        if (active()) current.recipe.push({ text: rawLine.slice(prefix.length), file, line: location.line });
        continue;
      }
      const stripped = stripComment(rawLine);
      const trimmed = stripped.trim();
      const directive = /^(ifeq|ifneq|ifdef|ifndef|else|endif)(?=\s|$|\()/.exec(trimmed);
      if (directive) {
        const rest = trimmed.slice(directive[1].length);
        if (directive[1] === 'endif') {
          if (!conditions.length) fail('extraneous \'endif\'');
          conditions.pop();
        } else if (directive[1] === 'else') {
          const top = conditions.at(-1);
          if (!top) fail('extraneous \'else\'');
          const nested = /^\s*(ifeq|ifneq|ifdef|ifndef)(?=\s|\()/.exec(rest);
          if (top.taken) top.active = false;
          else if (nested) {
            const outer = conditions.slice(0, -1).every((condition) => condition.active);
            top.active = outer && await conditionTrue(nested[1], rest.slice(nested[0].length));
            top.taken = top.active;
          } else {
            top.active = conditions.slice(0, -1).every((condition) => condition.active);
            top.taken = true;
          }
        } else {
          const outer = active();
          const value = outer ? await conditionTrue(directive[1], rest) : false;
          conditions.push({ active: value, taken: value || !outer });
        }
        continue;
      }
      if (!active()) continue;
      if (trimmed === '') continue;
      const defineMatch = /^((?:override|export)\s+)*define\s+(.*?)\s*(::=|:=|\?=|\+=|!=|=)?\s*$/.exec(trimmed);
      if (defineMatch) {
        definition = { key: defineMatch[2], operator: defineMatch[3] ?? '=', body: [], depth: 1, origin: /override/.test(defineMatch[0].split('define')[0]) ? 'override' : 'file', exported: /export/.test(defineMatch[0].split('define')[0]) ? true : undefined };
        current = null;
        continue;
      }
      const vpath = /^vpath(?:\s+(.*))?$/.exec(trimmed);
      if (vpath) {
        current = null;
        const [pattern, ...rest] = words(await expand(vpath[1] ?? '', null));
        const dirs = rest.flatMap((entry) => entry.split(':')).filter(Boolean);
        if (pattern === undefined) vpathRules.length = 0;
        else if (!dirs.length) vpathRules.splice(0, vpathRules.length, ...vpathRules.filter((entry) => entry.pattern !== pattern));
        else vpathRules.push({ pattern, dirs });
        continue;
      }
      const include = /^(-?include|sinclude)\s+(.*)$/.exec(trimmed);
      if (include) {
        current = null;
        for (const included of words(await expand(include[2], null))) {
          const path = posix.resolve(cwd, included);
          if (!existsSync(path)) {
            if (include[1] === 'include') fail(`${included}: No such file or directory`);
            continue;
          }
          makefileList.push(included);
          const saved = location;
          await parse(readFileSync(path, 'utf8'), included);
          location = saved;
        }
        continue;
      }
      if (rawLine.startsWith(prefix) && !current) fail('recipe commences before first target');
      const modifiers = /^((?:(?:override|export|unexport|private)\s+)*)(.*)$/s.exec(trimmed);
      const modifierWords = words(modifiers[1]);
      const body = modifiers[2];
      const ruleColon = topLevelIndex(body, (char, at) => char === ':' && !/^:{0,2}=/.test(body.slice(at + 1)) && !(at > 0 && body[at + 1] === '=' ) && !/^[A-Za-z]:[\\/]/.test(body.slice(at - 1)));
      const equals = topLevelIndex(body, (char) => char === '=');
      if (equals !== -1 && (ruleColon === -1 || equals < ruleColon)) {
        const match = ASSIGNMENT.exec(body);
        if (match) {
          current = null;
          const origin = modifierWords.includes('override') ? 'override' : 'file';
          const exported = modifierWords.includes('export') ? true : modifierWords.includes('unexport') ? false : undefined;
          await assign(match[1], match[2], match[3], { origin, exported });
          continue;
        }
      }
      if (ruleColon === -1) {
        if (modifierWords.length && body !== '') {
          current = null;
          for (const key of words(await expand(body, null))) {
            const found = variables.get(key);
            if (modifierWords.includes('export') || modifierWords.includes('unexport')) {
              const exported = modifierWords.includes('export');
              if (found) found.exported = exported;
              else variables.set(key, { value: '', flavor: 'recursive', origin: 'file', exported, unset: true });
            }
          }
          continue;
        }
        if (modifierWords.includes('export') && body === '') {
          for (const entry of variables.values()) entry.exported = entry.exported ?? true;
          continue;
        }
        if (body.includes('$')) {
          const expanded = (await expand(body, null)).trim();
          if (expanded === '') continue;
          if (expanded !== body.trim()) {
            await parse(expanded, file, location.line);
            continue;
          }
        }
        const spaces = /^( {8,})/.exec(rawLine);
        fail(spaces ? `missing separator (did you mean TAB instead of ${spaces[1].length} spaces?)` : 'missing separator');
      }
      const targetsText = await expand(body.slice(0, ruleColon), null);
      let rest = body.slice(ruleColon + 1);
      const doubleColon = rest.startsWith(':');
      if (doubleColon) rest = rest.slice(1);
      const targets = words(targetsText);
      if (targets.length === 0) {
        if (rest.trim() === '') continue;
        fail('missing target pattern');
      }
      const semicolon = topLevelIndex(rest, (char) => char === ';');
      const inline = semicolon === -1 ? null : rest.slice(semicolon + 1);
      if (semicolon !== -1) rest = rest.slice(0, semicolon);
      const targetAssignment = ASSIGNMENT.exec(rest);
      if (targetAssignment && topLevelIndex(rest, (char) => char === '=') !== -1) {
        const assignmentModifiers = /^((?:(?:override|export|private)\s+)*)(.*)$/s.exec(targetAssignment[1].trim());
        for (const target of targets) {
          const rule = ruleFor(target);
          await assign(assignmentModifiers[2], targetAssignment[2], targetAssignment[3], { target: rule.variables, origin: assignmentModifiers[1].includes('override') ? 'override' : 'file' });
        }
        current = null;
        continue;
      }
      let staticPattern = null;
      const secondColon = topLevelIndex(rest, (char) => char === ':');
      if (secondColon !== -1) {
        staticPattern = (await expand(rest.slice(0, secondColon), null)).trim();
        rest = rest.slice(secondColon + 1);
      }
      const bar = topLevelIndex(rest, (char) => char === '|');
      const prereqs = words(await expand(bar === -1 ? rest : rest.slice(0, bar), null));
      const orderOnly = bar === -1 ? [] : words(await expand(rest.slice(bar + 1), null));
      const recipe = [];
      if (inline !== null) recipe.push({ text: inline.replace(/^\s+/, ''), file, line: location.line });
      if (targets.every((target) => target.includes('%')) && !staticPattern) {
        const rule = { targets, prereqs, orderOnly, recipe, location: { ...location } };
        patternRules.push(rule);
        current = rule;
        continue;
      }
      const group = [];
      for (const target of targets) {
        if (target === '.PHONY' || special(target)) {
          const rule = ruleFor(target);
          rule.prereqs.push(...prereqs);
          if (target === '.DEFAULT') group.push({ rule, prereqs });
          continue;
        }
        const rule = ruleFor(target);
        const ownPrereqs = staticPattern ? prereqs.map((prereq) => patsubst(staticPattern, prereq, target)) : prereqs;
        const ownOrderOnly = staticPattern ? orderOnly.map((prereq) => patsubst(staticPattern, prereq, target)) : orderOnly;
        if (staticPattern && stemOf(staticPattern, target) === null) {
          write('stderr', `${file}:${location.line}: target '${target}' doesn't match the target pattern\n`);
        }
        rule.prereqs.push(...ownPrereqs);
        rule.orderOnly.push(...ownOrderOnly);
        rule.doubleColon = doubleColon;
        if (staticPattern) rule.stem = stemOf(staticPattern, target) ?? '';
        group.push({ rule, prereqs: ownPrereqs });
        if (defaultGoal === null && !target.startsWith('.') || defaultGoal === null && target.includes('/')) {
          const explicit = variables.get('.DEFAULT_GOAL');
          if (!explicit || explicit.value === '') defaultGoal = target;
        }
      }
      current = { recipe };
      for (const { rule, prereqs: own } of group) rule.blocks.push({ recipe, location: { ...location }, prereqs: own });
    }
    if (definition) fail(`missing 'endef', unterminated 'define'`);
    if (conditions.length) {
      location = { file, line: text.split('\n').length };
      fail(`missing 'endif'`);
    }
  };

  const recipeEnv = (context) => {
    const exportAll = rules.has('.EXPORT_ALL_VARIABLES');
    const result = { ...env, [MERGED_VARIABLE]: '' };
    for (const [key, entry] of variables) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      if (entry.exported === false) delete result[key];
      else if (entry.exported || exportAll || (entry.origin === 'command line')) result[key] = entry.value;
    }
    for (const [key, entry] of context?.targetVariables ?? []) if (entry.exported || exportAll) result[key] = entry.value;
    result.MAKELEVEL = String(level + 1);
    result.MAKEFLAGS = makeflagsText(options, flags);
    if (!result.MAKEFLAGS) delete result.MAKEFLAGS;
    return result;
  };

  const recipeEnvExpanded = async (context) => {
    const result = recipeEnv(context);
    for (const [key, entry] of variables) {
      if (Object.hasOwn(result, key) && entry.origin !== 'environment' && entry.flavor === 'recursive' && entry.value.includes('$')) result[key] = await valueOf(key, context);
    }
    return result;
  };

  const loadMakefiles = async () => {
    const files = options.files.length ? options.files : MAKEFILES.filter((file) => existsSync(posix.resolve(cwd, file))).slice(0, 1);
    for (const file of files) {
      const path = file === '-' ? null : posix.resolve(cwd, file);
      if (path && !existsSync(path)) {
        write('stderr', `${name}: ${file}: No such file or directory\n`);
        throw new MakeStop(`${name}: *** No rule to make target '${file}'.  Stop.\n`);
      }
      makefileList.push(file);
      variables.set('MAKEFILE_LIST', { value: makefileList.join(' '), flavor: 'simple', origin: 'file' });
      await parse(readFileSync(path, 'utf8'), file);
      location = { file: '', line: 0 };
    }
    warnOverrides();
    return files.length > 0;
  };

  const phony = () => new Set(rules.get('.PHONY')?.prereqs ?? []);

  const recipeBlock = (rule) => rule?.blocks.filter((block) => block.recipe.length).at(-1) ?? null;

  const warnOverrides = () => {
    for (const rule of rules.values()) {
      if (rule.doubleColon) continue;
      const filled = rule.blocks.filter((block) => block.recipe.length);
      for (let at = 1; at < filled.length; at++) {
        write('stderr', `${filled[at].location.file}:${filled[at].location.line}: warning: overriding recipe for target '${rule.target}'\n`);
        write('stderr', `${filled[at - 1].location.file}:${filled[at - 1].location.line}: warning: ignoring old recipe for target '${rule.target}'\n`);
      }
    }
  };

  const patternFor = (target, depth = 0) => {
    for (const rule of patternRules) {
      if (!rule.recipe.length) continue;
      for (const pattern of rule.targets) {
        const stem = stemOf(pattern, target);
        if (stem === null) continue;
        const prereqs = rule.prereqs.map((prereq) => prereq.replaceAll('%', stem));
        const possible = prereqs.every((prereq) => existsSync(posix.resolve(cwd, search(prereq))) || rules.has(prereq) || (depth < 2 && patternFor(prereq, depth + 1)));
        if (possible) return { rule, stem, prereqs, orderOnly: rule.orderOnly.map((prereq) => prereq.replaceAll('%', stem)) };
      }
    }
    return null;
  };

  const states = new Map();
  let commandsRun = 0;
  let failed = false;

  const echoLine = (text) => write('stdout', `${text}\n`);

  const runRecipe = async (target, rule, givenPrereqs, givenOrderOnly, stem, recipe) => {
    located.delete(target);
    const prereqs = givenPrereqs.map(nameOf);
    const orderOnly = givenOrderOnly.map(nameOf);
    const updated = givenPrereqs.filter((prereq) => {
      const state = states.get(prereq);
      const time = modified(posix.resolve(cwd, nameOf(prereq)));
      const own = modified(posix.resolve(cwd, target));
      return own === null || time === null || time > own || state?.remade;
    });
    const unique = [...new Set(prereqs)];
    const context = {
      auto: { '@': target, '<': prereqs[0] ?? '', '^': unique.join(' '), '+': prereqs.join(' '), '?': [...new Set(updated.map(nameOf))].join(' '), '*': stem ?? '', '|': [...new Set(orderOnly)].join(' ') },
      targetVariables: rule?.variables,
    };
    const silentTarget = rules.get('.SILENT') && (rules.get('.SILENT').prereqs.length === 0 || rules.get('.SILENT').prereqs.includes(target));
    const ignoreTarget = rules.get('.IGNORE') && (rules.get('.IGNORE').prereqs.length === 0 || rules.get('.IGNORE').prereqs.includes(target));
    const oneShell = rules.has('.ONESHELL');
    const lines = [];
    for (const entry of recipe) {
      location = { file: entry.file, line: entry.line };
      lines.push({ ...entry, text: await expand(entry.text, context) });
    }
    const commands = oneShell && lines.length ? [{ ...lines[0], text: lines.map((line) => line.text).join('\n') }] : lines;
    if (flags.has('q')) {
      commandsRun++;
      return { ok: true, remade: true };
    }
    const environment = await recipeEnvExpanded(context);
    for (const command of commands) {
      let text = command.text;
      let silent = flags.has('s') || silentTarget;
      let ignore = flags.has('i') || ignoreTarget;
      let always = false;
      for (;;) {
        const head = /^[ \t]*([@+-])/.exec(text);
        if (!head) break;
        if (head[1] === '@') silent = true;
        else if (head[1] === '-') ignore = true;
        else always = true;
        text = text.slice(head[0].length);
      }
      const shown = oneShell ? text : text.replace(/^[ \t]+/, '');
      if (shown.trim() === '') continue;
      const recursive = /\$\(MAKE\)|\$\{MAKE\}/.test(recipe.find((entry) => entry.line === command.line)?.text ?? '');
      if (!silent || flags.has('n')) echoLine(shown);
      commandsRun++;
      if (flags.has('n') && !always && !recursive) continue;
      if (signal?.aborted) throw new MakeStop('', 130);
      const script = merged ? `{\n${shown}\n} 2>&1` : shown;
      const result = await exec(script, { cwd, env: environment, signal });
      if (result.stdout) write('stdout', String(result.stdout));
      if (result.stderr) write('stderr', String(result.stderr));
      const code = result.exitCode ?? 0;
      if (code !== 0) {
        const where = `${command.file}:${command.line}: ${target}`;
        if (ignore) {
          write('stderr', `${name}: [${where}] Error ${code} (ignored)\n`);
          continue;
        }
        write('stderr', `${name}: *** [${where}] Error ${code}\n`);
        if (rules.has('.DELETE_ON_ERROR') && !phony().has(target) && existsSync(posix.resolve(cwd, target))) {
          write('stderr', `${name}: *** Deleting file '${target}'\n`);
          unlinkSync(posix.resolve(cwd, target));
        }
        return { ok: false, remade: true };
      }
    }
    return { ok: true, remade: true };
  };

  const update = async (target, neededBy = null, chain = []) => {
    if (states.has(target)) return states.get(target);
    if (chain.includes(target)) {
      write('stderr', `${name}: Circular ${chain.at(-1)} <- ${target} dependency dropped.\n`);
      return { ok: true, remade: false, circular: true };
    }
    const rule = rules.get(target);
    const phonies = phony();
    const found = phonies.has(target) ? target : search(target);
    if (found !== target) located.set(target, found);
    const path = posix.resolve(cwd, found);
    let prereqs = rule?.prereqs ?? [];
    let orderOnly = rule?.orderOnly ?? [];
    let recipe = recipeBlock(rule)?.recipe ?? [];
    let stem = rule?.stem ?? null;
    if (!recipe.length && !phonies.has(target)) {
      const implicit = patternFor(target);
      if (implicit && (!rule || !existsSync(path) || implicit.prereqs.length)) {
        prereqs = [...implicit.prereqs, ...prereqs];
        orderOnly = [...implicit.orderOnly, ...orderOnly];
        recipe = implicit.rule.recipe;
        stem = implicit.stem;
      }
    }
    if (!rule && !recipe.length && !phonies.has(target)) {
      if (existsSync(path)) {
        const state = { ok: true, remade: false };
        states.set(target, state);
        return state;
      }
      const fallback = rules.get('.DEFAULT');
      if (recipeBlock(fallback)) recipe = recipeBlock(fallback).recipe;
      else {
        const message = neededBy ? `No rule to make target '${target}', needed by '${neededBy}'` : `No rule to make target '${target}'`;
        if (flags.has('k')) {
          write('stderr', `${name}: *** ${message}.\n`);
          const state = { ok: false, remade: false };
          states.set(target, state);
          return state;
        }
        throw new MakeStop(`${name}: *** ${message}.  Stop.\n`);
      }
    }
    const nextChain = [...chain, target];
    let ok = true;
    for (const prereq of [...prereqs, ...orderOnly]) {
      const state = await update(prereq, target, nextChain);
      if (!state.ok) {
        ok = false;
        if (!flags.has('k')) break;
      }
    }
    if (!ok) {
      if (flags.has('k')) write('stderr', `${name}: Target '${target}' not remade because of errors.\n`);
      const state = { ok: false, remade: false };
      states.set(target, state);
      return state;
    }
    const own = modified(path);
    const isPhony = phonies.has(target);
    const stale = flags.has('B') || isPhony || own === null || prereqs.some((prereq) => {
      const state = states.get(prereq);
      if (phonies.has(prereq)) return true;
      const time = modified(posix.resolve(cwd, nameOf(prereq)));
      return time === null ? Boolean(state?.remade) : time > own || (Boolean(state?.remade) && time >= own);
    });
    if (rule?.doubleColon) {
      let outcome = { ok: true, remade: false };
      for (const block of rule.blocks.filter((entry) => entry.recipe.length)) {
        const due = flags.has('B') || isPhony || own === null || block.prereqs.length === 0 || block.prereqs.some((prereq) => {
          const time = modified(posix.resolve(cwd, nameOf(prereq)));
          return phonies.has(prereq) || time === null || time > own || Boolean(states.get(prereq)?.remade);
        });
        if (!due) continue;
        outcome = await runRecipe(target, rule, block.prereqs, orderOnly, stem, block.recipe);
        if (!outcome.ok) break;
      }
      states.set(target, outcome);
      if (!outcome.ok) failed = true;
      return outcome;
    }
    if (!stale) {
      const state = { ok: true, remade: false };
      states.set(target, state);
      return state;
    }
    if (!recipe.length) {
      const state = { ok: true, remade: own === null || isPhony || prereqs.some((prereq) => states.get(prereq)?.remade) };
      states.set(target, state);
      return state;
    }
    const outcome = await runRecipe(target, rule, prereqs, orderOnly, stem, recipe);
    states.set(target, outcome);
    if (!outcome.ok) failed = true;
    return outcome;
  };

  const run = async () => {
    for (const override of [...options.inherited.filter((entry) => !options.overrides.some((own) => overrideName(own) === overrideName(entry))), ...options.overrides]) {
      const match = ASSIGNMENT.exec(override);
      if (match) await assign(match[1], match[2], match[3], { origin: 'command line', exported: true });
    }
    const found = await loadMakefiles();
    searchPath.push(...(await valueOf('VPATH', null) ?? '').split(/[:\s]+/).filter(Boolean));
    const ownFlags = variables.get('MAKEFLAGS');
    if (ownFlags && ownFlags.origin !== 'default') applyMakeflags(options, await valueOf('MAKEFLAGS', null), { inherit: false });
    const goals = options.goals.length ? options.goals : [];
    if (goals.length === 0) {
      const explicit = variables.get('.DEFAULT_GOAL')?.value?.trim();
      const goal = explicit || defaultGoal;
      if (!goal) throw new MakeStop(found ? `${name}: *** No targets.  Stop.\n` : `${name}: *** No targets specified and no makefile found.  Stop.\n`);
      goals.push(goal);
    }
    let exitCode = 0;
    for (const goal of goals) {
      const before = commandsRun;
      let state;
      try {
        state = await update(goal);
      } catch (error) {
        if (error instanceof MakeStop) throw error;
        throw error;
      }
      if (!state.ok) {
        exitCode = 2;
        if (!flags.has('k')) break;
        continue;
      }
      if (flags.has('q')) {
        if (commandsRun > before) exitCode = 1;
        continue;
      }
      if (commandsRun === before && !state.circular) {
        const rule = rules.get(goal);
        const hasRecipe = Boolean(recipeBlock(rule)) || Boolean(patternFor(goal));
        write('stdout', !hasRecipe || phony().has(goal) ? `${name}: Nothing to be done for '${goal}'.\n` : `${name}: '${goal}' is up to date.\n`);
      }
    }
    if (failed && exitCode === 0) exitCode = 2;
    return exitCode;
  };

  return { run };
};

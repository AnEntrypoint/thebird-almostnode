import { decodeBytes, encodeText } from './byte-text.js';
import { fileBytes, stdinBytes } from './shell-bytes.js';
import { failed, parseOptions } from './shell-options.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { RegexError, compileRegex } from './shell-regex.js';
import { patternTest } from './tar-names.js';
import { MISSING, look } from './shell-paths.js';

const USAGE = 'Usage: grep [OPTION]... PATTERNS [FILE]...\n';
const TRY = "Try 'grep --help' for more information.\n";
const HELP = `grep [OPTION]... PATTERNS [FILE]...
Search for PATTERNS, one per line, in each FILE.

  -E extended  -F fixed strings  -G basic (default)  -P Perl-like regular expressions
  -e PATTERNS  -f FILE  -i ignore case  -w whole words  -x whole lines  -z lines end in NUL
  -v invert  -m NUM stop after NUM lines  -c count  -l, -L list files with, without a match
  -o only the matches  -n line numbers  -b byte offsets  -H, -h with, without file names
  -q quiet  -s no messages about files  -Z NUL after file names  -T line up tabs
  -A NUM  -B NUM  -C NUM  -NUM lines of context  --group-separator=SEP  --no-group-separator
  -r, -R recursive (-R follows symlinks)  -d read|recurse|skip  --label=NAME for standard input
  --include=GLOB  --exclude=GLOB  --exclude-dir=GLOB  --exclude-from=FILE
  -a, --text  -I skip binary files  --binary-files=binary|text|without-match
  --color[=always|never|auto]

The exit status is 0 if a line is selected, 1 if none is, 2 after an error.`;
const SPEC = {
  short: '0123456789A:B:C:D:EFGHILPTUVX:abcd:e:f:hilm:noqRrsuvwxyZz',
  long: {
    'basic-regexp': 'G', 'extended-regexp': 'E', 'fixed-regexp': 'F', 'fixed-strings': 'F', 'perl-regexp': 'P',
    'after-context': 'A:', 'before-context': 'B:', 'binary-files': 'binary-files:', binary: 'U', 'byte-offset': 'b', context: 'C:', color: 'color::', colour: 'color::', count: 'c',
    devices: 'D:', directories: 'd:', exclude: 'exclude:', 'exclude-from': 'exclude-from:', 'exclude-dir': 'exclude-dir:', file: 'f:', 'files-with-matches': 'l', 'files-without-match': 'L',
    'group-separator': 'group-separator:', help: 'help', include: 'include:', 'ignore-case': 'i', 'no-ignore-case': 'no-ignore-case', 'initial-tab': 'T', label: 'label:', 'line-buffered': 'line-buffered',
    'line-number': 'n', 'line-regexp': 'x', 'max-count': 'm:', 'no-filename': 'h', 'no-group-separator': 'no-group-separator', 'no-messages': 's', null: 'Z', 'null-data': 'z', 'only-matching': 'o',
    quiet: 'q', recursive: 'r', 'dereference-recursive': 'R', regexp: 'e:', 'invert-match': 'v', silent: 'q', text: 'a', 'unix-byte-offsets': 'u', version: 'V', 'with-filename': 'H', 'word-regexp': 'w',
  },
  status: 2,
  usage: HELP,
};
const SYNTAXES = { E: 'extended', F: 'fixed', G: 'basic', P: 'perl' };
const COLORS = { always: true, yes: true, force: true, never: false, no: false, none: false, auto: false, tty: false, 'if-tty': false };
const INPUT = '(standard input)';

class GrepError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.exitCode = exitCode;
  }
}

const globTest = (pattern, anchored) => patternTest({ pattern, anchored, wildcards: true, matchSlash: true, ignoreCase: false, exact: true });

const selection = (rules) => {
  const listed = rules.map(({ glob, include }) => ({ include, given: globTest(glob, false), inner: globTest(glob, true) }));
  return (name, given) => {
    if (!listed.length) return false;
    const last = listed.findLast((rule) => rule[given ? 'given' : 'inner'].test(name));
    return last ? !last.include : listed[0].include;
  };
};

const settingsOf = async (parsed, syntax, ctx, warn) => {
  const settings = { syntax, before: null, after: null, max: Infinity, binary: 'binary', directories: 'read', names: null, separator: '--', label: INPUT, color: false, ignoreCase: false, patterns: null, rules: [], folders: [], follow: false };
  let digits = null;
  let context = null;
  const lines = (value) => {
    if (!/^\+?\d+$/.test(value)) throw new GrepError(`${value}: invalid context length argument`);
    return Number(value);
  };
  const readList = async (name) => {
    const read = name === '-' ? { bytes: stdinBytes(ctx.stdin) } : await fileBytes(name, ctx);
    if (read.error) throw new GrepError(`${name}: ${read.error}`);
    const text = decodeBytes(read.bytes);
    return text === '' ? [] : text.replace(/\n$/, '').split('\n');
  };
  for (const [flag, value] of parsed.flags) {
    if (/^\d$/.test(flag)) {
      digits = `${digits ?? ''}${flag}`;
      context = Number(digits);
      continue;
    }
    digits = null;
    if (Object.hasOwn(SYNTAXES, flag)) {
      if (settings.syntax !== null && settings.syntax !== SYNTAXES[flag]) throw new GrepError('conflicting matchers specified');
      settings.syntax = SYNTAXES[flag];
    } else if (flag === 'A') settings.after = lines(value);
    else if (flag === 'B') settings.before = lines(value);
    else if (flag === 'C') context = lines(value);
    else if (flag === 'e') (settings.patterns ??= []).push(...value.split('\n'));
    else if (flag === 'f') (settings.patterns ??= []).push(...await readList(value));
    else if (flag === 'i' || flag === 'y') settings.ignoreCase = true;
    else if (flag === 'no-ignore-case') settings.ignoreCase = false;
    else if (flag === 'm') {
      if (!/^[+-]?\d+$/.test(value)) throw new GrepError('invalid max count');
      settings.max = Number(value) < 0 ? Infinity : Number(value);
    } else if (flag === 'a') settings.binary = 'text';
    else if (flag === 'I') settings.binary = 'without-match';
    else if (flag === 'binary-files') {
      if (!['binary', 'text', 'without-match'].includes(value)) throw new GrepError('unknown binary-files type');
      settings.binary = value;
    } else if (flag === 'r' || flag === 'R') {
      settings.directories = 'recurse';
      settings.follow = flag === 'R';
    } else if (flag === 'd') {
      const action = ['read', 'recurse', 'skip'].filter((one) => one.startsWith(value));
      if (action.length !== 1) throw new GrepError(`${action.length ? 'ambiguous' : 'invalid'} argument ‘${value}’ for ‘--directories’\nValid arguments are:\n  - ‘read’\n  - ‘recurse’\n  - ‘skip’\n${USAGE}${TRY.trimEnd()}`, 1);
      [settings.directories] = action;
      if (settings.directories === 'recurse') settings.follow = false;
    } else if (flag === 'D') {
      if (value !== 'read' && value !== 'skip') throw new GrepError('unknown devices method');
    } else if (flag === 'H' || flag === 'h') settings.names = flag === 'H';
    else if (flag === 'l' || flag === 'L') settings.list = flag;
    else if (flag === 'group-separator') settings.separator = value;
    else if (flag === 'no-group-separator') settings.separator = null;
    else if (flag === 'label') settings.label = value;
    else if (flag === 'color') {
      if (!Object.hasOwn(COLORS, value ?? 'auto')) return { help: { stdout: `Usage: ${HELP}\n`, stderr: '', exitCode: 0 } };
      settings.color = COLORS[value ?? 'auto'];
    } else if (flag === 'include' || flag === 'exclude') settings.rules.push({ glob: value, include: flag === 'include' });
    else if (flag === 'exclude-from') settings.rules.push(...(await readList(value)).filter(Boolean).map((glob) => ({ glob, include: false })));
    else if (flag === 'exclude-dir') settings.folders.push({ glob: value.replace(/(?!^)\/+$/, ''), include: false });
    else if (flag === 'u') warn('warning: --unix-byte-offsets (-u) is obsolete');
  }
  settings.before ??= context;
  settings.after ??= context;
  return settings;
};

const painted = (code, text) => `\x1b[${code}m\x1b[K${text}\x1b[m\x1b[K`;

const grepWith = async (settings, parsed, regex, operands, ctx, streams) => {
  const has = (flag) => parsed.has(flag);
  const quiet = has('q');
  const listing = settings.list ?? null;
  const counting = has('c') && !listing && !quiet;
  const invert = has('v');
  const ending = has('z') ? '\0' : '\n';
  const text = settings.binary === 'text';
  const grouped = settings.before !== null || settings.after !== null;
  const before = settings.before ?? 0;
  const after = settings.after ?? 0;
  const paint = settings.color ? painted : (code, value) => value;
  const skipFile = selection(settings.rules);
  const skipFolder = selection(settings.folders);
  let printed = false;
  let matched = false;

  const search = (bytes, name, named, size) => {
    const source = decodeBytes(bytes);
    const nulls = !text && ending === '\n' && source.includes('\0');
    if (nulls && settings.binary === 'without-match') return 0;
    const possible = invert || regex.literals === null || regex.literals.some((literal) => source.includes(literal));
    if (source === '' || !possible) return 0;
    const lines = source.split(nulls ? /[\0\n]/ : ending);
    if (lines.at(-1) === '') lines.pop();
    const width = has('T') ? (size === null ? 19 : String(size).length) : 0;
    const offsets = has('b') ? [0] : null;
    const offsetOf = (at) => {
      while (offsets.length <= at) offsets.push(offsets.at(-1) + encodeText(lines[offsets.length - 1]).length + 1);
      return offsets[at];
    };
    let broken = false;
    const piece = (at, mark, line, start, content, shown) => {
      if (!text && !content.isWellFormed()) {
        broken = true;
        return;
      }
      const parts = [];
      if (named) parts.push(paint('35', name), has('Z') ? '\0' : paint('36', mark));
      if (has('n')) parts.push(paint('32', String(at + 1).padStart(width)), paint('36', mark));
      if (offsets) parts.push(paint('32', String(offsetOf(at) + (start ? encodeText(line.slice(0, start)).length : 0)).padStart(width)), paint('36', mark));
      if (width && content !== '' && parts.length) parts.push('\t');
      streams.out(`${parts.join('')}${shown}${ending}`);
    };
    const highlighted = (line) => {
      let shown = '';
      let from = 0;
      let at = 0;
      while (at <= line.length) {
        const found = regex.find(line, at);
        if (!found) break;
        if (found.end === found.start) {
          at = found.end + 1;
          continue;
        }
        shown += line.slice(from, found.start) + painted('01;31', line.slice(found.start, found.end));
        from = found.end;
        at = found.end;
      }
      return shown + line.slice(from);
    };
    const show = (at, chosen) => {
      const line = lines[at];
      const mark = chosen ? ':' : '-';
      if (!has('o')) {
        piece(at, mark, line, 0, line, settings.color && chosen !== invert ? highlighted(line) : line);
        return;
      }
      if (!chosen || invert) return;
      let from = 0;
      while (from <= line.length && !broken) {
        const found = regex.find(line, from);
        if (!found) return;
        if (found.end === found.start) {
          from = found.end + (line.codePointAt(found.end) > 0xffff ? 2 : 1);
          continue;
        }
        const part = line.slice(found.start, found.end);
        piece(at, mark, line, found.start, part, paint('01;31', part));
        from = found.end;
      }
    };
    let selected = 0;
    let last = -1;
    let shownTo = -1;
    let pending = 0;
    for (let at = 0; at < lines.length; at++) {
      const done = selected >= settings.max;
      if (done && pending === 0) break;
      if (!done && regex.test(lines[at]) !== invert) {
        selected++;
        last = at;
        if (quiet || listing || (nulls && !counting)) break;
        if (counting) continue;
        const first = Math.max(shownTo + 1, at - before);
        if (grouped && printed && (first !== shownTo + 1 || shownTo === -1) && settings.separator !== null) streams.out(`${paint('36', settings.separator)}\n`);
        for (let line = first; line < at; line++) show(line, false);
        show(at, true);
        printed = true;
        shownTo = at;
        pending = after;
      } else if (pending > 0) {
        show(at, false);
        shownTo = at;
        pending--;
      }
    }
    if (selected > 0 && !quiet && !listing && !counting && (nulls || (broken && settings.binary === 'binary'))) streams.err(`grep: ${name}: binary file matches\n`);
    if (size === null && !quiet && !listing && selected >= settings.max) streams.taken = encodeText(lines.slice(0, last + 1).join(ending)).length + 1;
    return selected;
  };

  const report = (bytes, name, named, size) => {
    const selected = search(bytes, name, named, size);
    if (selected > 0) matched = true;
    if (quiet) return;
    if (counting) streams.out(`${named ? paint('35', name) + (has('Z') ? '\0' : paint('36', ':')) : ''}${selected}\n`);
    else if (listing && (selected > 0) === (listing === 'l')) streams.out(`${paint('35', name)}${has('Z') ? '\0' : '\n'}`);
  };

  const complain = (name, message) => {
    if (!has('s')) streams.err(`grep: ${name}: ${message}\n`);
    streams.fail();
  };

  const file = async (name, path, named) => {
    let bytes;
    try {
      bytes = new Uint8Array(await ctx.fs.readFileBuffer(path));
    } catch (error) {
      return complain(name, /EACCES|permission/i.test(error?.message ?? '') ? 'Permission denied' : MISSING);
    }
    return report(bytes, name, named, bytes.length);
  };

  const walk = async (folder, path, shown, trail) => {
    for (const child of await ctx.fs.readdir(path)) {
      if (quiet && matched) return;
      const inner = `${path === '/' ? '' : path}/${child}`;
      const name = `${shown}${child}`;
      const link = await ctx.fs.lstat(inner).catch(() => null);
      if (!link || (link.isSymbolicLink && !settings.follow)) continue;
      const info = link.isSymbolicLink ? await ctx.fs.stat(inner).catch(() => null) : link;
      if (!info) complain(name, MISSING);
      else if (info.isDirectory) {
        if (skipFolder(child, false)) continue;
        const real = settings.follow ? await ctx.fs.realpath(inner).catch(() => inner) : inner;
        if (trail.includes(real)) streams.err(`grep: ${name}: warning: recursive directory loop\n`);
        else await walk(name, inner, `${name}/`, [...trail, real]);
      } else if (!info.isCharacterDevice && !skipFile(child, false)) await file(name, inner, settings.names ?? true);
    }
  };

  for (const operand of operands) {
    if (quiet && matched) break;
    const named = settings.names ?? operands.length > 1;
    if (operand.stdin) {
      if (!skipFile('-', true)) report(stdinBytes(ctx.stdin), settings.label, named, null);
      continue;
    }
    const { name } = operand;
    const path = ctx.fs.resolvePath(ctx.cwd, name);
    const { info, reason } = await look(ctx, name);
    if (!info) complain(name, reason);
    else if (!info.isDirectory) {
      if (!skipFile(name, true)) await file(name, path, named);
    } else if (settings.directories === 'skip' || (!operand.implied && skipFolder(name.replace(/(?!^)\/+$/, ''), true))) continue;
    else if (settings.directories === 'read') complain(name, 'Is a directory');
    else await walk(name, path, operand.implied ? '' : name.endsWith('/') ? name : `${name}/`, [await ctx.fs.realpath(path).catch(() => path)]);
  }
  return matched;
};

export const grepCommand = (syntax = null) => async (args, ctx) => {
  const parsed = parseOptions('grep', args, SPEC);
  if (parsed.help) return parsed.help;
  if (parsed.failure) return failed(parsed.failure.stderr.replace(/\nTry '/, `\n${USAGE}Try '`), 2);
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const written = { stdout: [], stderr: [] };
  let status = 0;
  const streams = {
    out: (line) => written.stdout.push(line),
    err: (line) => written[merged ? 'stdout' : 'stderr'].push(line),
    fail: () => {
      status = 2;
    },
  };
  const finish = (exitCode) => ({ stdout: written.stdout.join(''), stderr: written.stderr.join(''), exitCode, ...(streams.taken === undefined ? {} : { internalStdinConsumed: streams.taken }) });
  const warn = (message) => streams.err(`grep: ${message}\n`);
  try {
    const settings = await settingsOf(parsed, syntax, ctx, warn);
    if (settings.help) return settings.help;
    const names = [...parsed.operands];
    if (settings.patterns === null) {
      if (!names.length) return failed(`${USAGE}${TRY}`, 2);
      settings.patterns = names.shift().split('\n');
    }
    if (settings.syntax === 'perl' && settings.patterns.length > 1) throw new GrepError('the -P option only supports a single pattern');
    const regex = compileRegex({ patterns: [...new Set(settings.patterns)], syntax: settings.syntax ?? 'basic', ignoreCase: settings.ignoreCase, word: parsed.has('w') && !parsed.has('x'), line: parsed.has('x'), zero: parsed.has('z'), warn: (message) => warn(`warning: ${message}`) });
    if (settings.max === 0 && settings.list !== 'L') return finish(1);
    const recursing = settings.directories === 'recurse';
    const operands = names.length ? names.map((name) => (name === '-' ? { stdin: true } : { name })) : [recursing ? { name: '.', implied: true } : { stdin: true }];
    const matched = await grepWith(settings, parsed, regex, operands, ctx, streams);
    return finish(matched && (status === 0 || parsed.has('q')) ? 0 : status || 1);
  } catch (error) {
    if (!(error instanceof GrepError) && !(error instanceof RegexError)) throw error;
    warn(error.message);
    return finish(error.exitCode ?? 2);
  }
};

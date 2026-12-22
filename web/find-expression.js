import { gnuDateSeconds } from './shell-date-parse.js';
import { gnuQuote } from './shell-errors.js';
import { adjustMode, compileMode } from './shell-mode.js';
import { compileFormat } from './shell-find.js';
import { RegexError, compileRegex } from './shell-regex.js';
import { GROUPS, USERS } from './system-info.js';
import { patternTest } from './tar-names.js';

export class FindError extends Error {}

const fail = (message) => {
  throw new FindError(message);
};

const REGEX_TYPES = ['findutils-default', 'ed', 'emacs', 'gnu-awk', 'grep', 'posix-awk', 'awk', 'posix-basic', 'posix-egrep', 'egrep', 'posix-extended', 'posix-minimal-basic', 'sed'];
const BASIC = new Set(['ed', 'grep', 'posix-basic', 'posix-minimal-basic', 'sed']);
const EMACS = new Set(['findutils-default', 'emacs']);
const UNITS = { b: 512, c: 1, w: 2, k: 1024, M: 1024 ** 2, G: 1024 ** 3 };
const TYPES = 'bcdpflsD';
const BINARY = new Set(['-a', '-and', '-o', '-or', ',']);
const DAY = 86400;

const fromEmacs = (pattern) => pattern.replace(/\[\^?\]?(?:\[:[a-z]+:\]|[^\]])*\]|\\[^]|[(){}|]/g, (piece) => {
  if (piece.length === 1) return `\\${piece}`;
  if (/^\\[(){}|]$/.test(piece)) return piece[1] === '{' || piece[1] === '}' ? piece : piece[1];
  return piece;
});

const regexTest = (pattern, type, ignoreCase) => {
  try {
    const compiled = compileRegex({ patterns: [EMACS.has(type) ? fromEmacs(pattern) : pattern], syntax: BASIC.has(type) ? 'basic' : 'extended', ignoreCase, line: true, warn: () => {} });
    return (text) => compiled.test(text);
  } catch (error) {
    if (!(error instanceof RegexError)) throw error;
    return fail(`failed to compile regular expression '${pattern}': ${error.message}`);
  }
};

const globTest = (pattern, ignoreCase) => {
  const regex = patternTest({ pattern, anchored: true, wildcards: true, matchSlash: true, ignoreCase, exact: true });
  return (text) => regex.test(text);
};

const compared = (text, name) => {
  const match = /^([-+]?)(\d+)$/.exec(text);
  if (!match) fail(`invalid argument \`${text}' to \`${name}'`);
  const [, sign, digits] = match;
  const limit = Number(digits);
  return (value) => (sign === '+' ? value > limit : sign === '-' ? value < limit : value === limit);
};

const aged = (text, name, unit, nowMs) => {
  const match = /^([-+]?)(\d+\.?\d*|\.\d+)$/.exec(text);
  if (!match) fail(`invalid argument \`${text}' to \`${name}'`);
  const [, sign, digits] = match;
  const span = Number(digits) * unit;
  return (ms) => {
    const age = (nowMs - ms) / 1000;
    if (unit === DAY) return sign === '+' ? age >= span + DAY : sign === '-' ? age < span : age >= span && age < span + DAY;
    return sign === '+' ? age > span : sign === '-' ? age < span : age >= span - unit && age < span;
  };
};

const sized = (text) => {
  if (text === '') fail('invalid null argument to -size');
  const match = /^([-+]?)(\d*)([^]?)$/.exec(text);
  if (!match || (match[3] && !Object.hasOwn(UNITS, match[3]))) fail(`invalid -size type \`${match?.[3] ?? text.at(-1)}'`);
  const [, sign, digits, letter] = match;
  if (!digits) fail(`Invalid argument \`${text}' to -size`);
  const limit = Number(digits);
  const unit = UNITS[letter || 'b'];
  return (size) => {
    const count = Math.ceil(size / unit);
    return sign === '+' ? count > limit : sign === '-' ? count < limit : count === limit;
  };
};

const typed = (text, name) => {
  if (text === '') fail(`Arguments to ${name} should contain at least one letter`);
  const letters = new Set();
  for (let at = 0; at < text.length; at += 2) {
    const letter = text[at];
    if (!TYPES.includes(letter)) fail(`Unknown argument to ${name}: ${letter}`);
    if (letters.has(letter)) fail(`Duplicate file type '${letter}' in the argument list to ${name}.`);
    letters.add(letter);
    if (at + 1 < text.length && text[at + 1] !== ',') fail(`Must separate multiple arguments to ${name} using: ','`);
    if (at + 2 === text.length) fail(`Last file type in list argument to ${name} is missing, i.e., list is ending on: ','`);
  }
  return letters;
};

const permitted = (text) => {
  const kind = /^[-/]/.test(text) ? text[0] : '';
  const changes = text === kind ? null : compileMode(text.slice(kind.length));
  if (!changes) fail(`invalid mode ${gnuQuote(text)}`);
  const mode = adjustMode(0, false, 0, changes);
  return (bits) => (kind === '-' ? (bits & mode) === mode : kind === '/' ? mode === 0 || (bits & mode) !== 0 : bits === mode);
};

const identity = (text, known, name, what) => {
  if (text === '') fail(`The argument to ${name} should not be empty`);
  if (Object.hasOwn(known, text)) return known[text];
  if (/^\d+$/.test(text)) return Number(text);
  return fail(what === 'user' ? `'${text}' is not the name of a known user` : `'${text}' is not the name of an existing group`);
};

const commandOf = (args, at, name) => {
  const words = [];
  let batch = false;
  let end = at;
  for (; end < args.length; end++) {
    if (args[end] === ';') break;
    if (args[end] === '+' && !name.startsWith('-ok') && words.at(-1) === '{}') {
      batch = true;
      break;
    }
    words.push(args[end]);
  }
  if (end >= args.length) {
    const near = args.slice(at).findIndex((arg, index, all) => arg === '+' && all[index - 1]?.includes('{}'));
    if (near > 0 && !name.startsWith('-ok')) fail(`In '${name} ... {} +' the '{}' must appear by itself, but you specified '${args[at + near - 1]}'`);
  }
  if (end >= args.length || !words.length) fail(`missing argument to \`${name}'`);
  if (batch && words.filter((word) => word.includes('{}')).length > 1) fail(`Only one instance of {} is supported with ${name} ... +`);
  return { words, batch, end };
};

export const parseExpression = async (args, start, { statOf, timeOf, openFile, options, warn }) => {
  let at = start;
  let last = null;
  let regexType = 'findutils-default';
  let acts = false;
  let deletes = false;
  let prunes = false;
  const execs = [];

  const value = (name) => {
    if (at + 1 >= args.length) fail(/^-newer.t$/.test(name) ? `The '${name}' test needs an argument` : `missing argument to \`${name}'`);
    at += 1;
    return args[at];
  };
  const depthOf = (name) => {
    const text = value(name);
    if (!/^\d+$/.test(text)) fail(`Expected a positive decimal integer argument to ${name}, but got ${gnuQuote(text)}`);
    return Number(text);
  };
  const yes = () => true;
  const action = (run) => {
    acts = true;
    return run;
  };
  const format = (name) => {
    const compiled = compileFormat(value(name));
    if (compiled.error) fail(compiled.error);
    warn(compiled.warnings);
    return compiled.pieces;
  };

  const PRIMARIES = {
    '-true': () => yes,
    '-false': () => () => false,
    '-depth': () => {
      options.depth = true;
      options.explicitDepth = true;
      return yes;
    },
    '-d': () => PRIMARIES['-depth'](),
    '-maxdepth': () => {
      options.max = depthOf('-maxdepth');
      return yes;
    },
    '-mindepth': () => {
      options.min = depthOf('-mindepth');
      return yes;
    },
    '-follow': () => {
      options.follow = 'L';
      return yes;
    },
    '-daystart': () => {
      const midnight = new Date(options.now);
      midnight.setHours(24, 0, 0, 0);
      options.now = midnight.getTime();
      return yes;
    },
    '-regextype': () => {
      regexType = value('-regextype');
      if (!REGEX_TYPES.includes(regexType)) fail(`Unknown regular expression type ${gnuQuote(regexType)}; valid types are ${REGEX_TYPES.map((one) => `'${one}'`).join(', ')}.`);
      return yes;
    },
    '-type': () => {
      const letters = typed(value('-type'), '-type');
      return (entry) => letters.has(entry.type);
    },
    '-xtype': () => {
      const letters = typed(value('-xtype'), '-xtype');
      return async (entry) => letters.has(await entry.otherType());
    },
    '-size': () => {
      const test = sized(value('-size'));
      return async (entry) => test((await entry.details()).size);
    },
    '-empty': () => async (entry) => (entry.type === 'd' ? (await entry.names()).length === 0 : entry.type === 'f' && (await entry.details()).size === 0),
    '-perm': () => {
      const test = permitted(value('-perm'));
      return async (entry) => test((await entry.info()).mode & 0o7777);
    },
    '-links': () => {
      const test = compared(value('-links'), '-links');
      return async (entry) => test((await entry.details()).links);
    },
    '-inum': () => {
      const test = compared(value('-inum'), '-inum');
      return async (entry) => test((await entry.details()).ino);
    },
    '-samefile': async () => {
      const target = await statOf(value('-samefile'));
      return async (entry) => (await entry.details()).ino === target.ino && (await entry.details()).device.join() === target.device.join();
    },
    '-uid': () => {
      const test = compared(value('-uid'), '-uid');
      return async (entry) => test((await entry.info()).uid ?? USERS.user);
    },
    '-gid': () => {
      const test = compared(value('-gid'), '-gid');
      return async (entry) => test((await entry.info()).gid ?? GROUPS.user);
    },
    '-user': () => {
      const id = identity(value('-user'), USERS, '-user', 'user');
      return async (entry) => ((await entry.info()).uid ?? USERS.user) === id;
    },
    '-group': () => {
      const id = identity(value('-group'), GROUPS, '-group', 'group');
      return async (entry) => ((await entry.info()).gid ?? GROUPS.user) === id;
    },
    '-nouser': () => () => false,
    '-nogroup': () => () => false,
    '-fstype': () => {
      const type = value('-fstype');
      return () => type === 'tmpfs';
    },
    '-newer': async () => {
      const reference = (await statOf(value('-newer'))).times.y;
      return async (entry) => (await entry.details()).times.y > reference;
    },
    '-anewer': async () => {
      const reference = (await statOf(value('-anewer'))).times.y;
      return async (entry) => (await entry.details()).times.x > reference;
    },
    '-cnewer': async () => {
      const reference = (await statOf(value('-cnewer'))).times.y;
      return async (entry) => (await entry.details()).times.z > reference;
    },
    '-used': () => {
      const test = compared(value('-used'), '-used');
      return async (entry) => {
        const { times } = await entry.details();
        return test(Math.floor((times.x - times.z) / 1000 / DAY));
      };
    },
    '-readable': () => async (entry) => ((await entry.followed()).mode & 0o444) !== 0,
    '-writable': () => async (entry) => ((await entry.followed()).mode & 0o222) !== 0,
    '-executable': () => async (entry) => ((await entry.followed()).mode & 0o111) !== 0,
    '-prune': () => {
      prunes = true;
      return (entry) => {
        entry.pruned = true;
        return true;
      };
    },
    '-quit': () => (entry, run) => {
      run.quit = true;
      return true;
    },
    '-print': () => action((entry, run) => run.print(`${entry.path}\n`)),
    '-print0': () => action((entry, run) => run.print(`${entry.path}\0`)),
    '-printf': () => {
      const pieces = format('-printf');
      return action(async (entry, run) => run.print(await run.render(pieces, entry)));
    },
    '-ls': () => action(async (entry, run) => run.print(await run.listing(entry))),
    '-fprint': async () => {
      const sink = await openFile(value('-fprint'));
      return action((entry) => sink(`${entry.path}\n`));
    },
    '-fprint0': async () => {
      const sink = await openFile(value('-fprint0'));
      return action((entry) => sink(`${entry.path}\0`));
    },
    '-fls': async () => {
      const sink = await openFile(value('-fls'));
      return action(async (entry, run) => sink(await run.listing(entry)));
    },
    '-fprintf': async () => {
      const sink = await openFile(value('-fprintf'));
      const pieces = format('-fprintf');
      return action(async (entry, run) => sink(await run.render(pieces, entry)));
    },
    '-delete': () => {
      deletes = true;
      options.depth = true;
      return action((entry, run) => run.remove(entry));
    },
  };
  for (const name of ['-exec', '-execdir', '-ok', '-okdir']) {
    PRIMARIES[name] = () => {
      const { words, batch, end } = commandOf(args, at + 1, name);
      at = end;
      const command = { words, batch, here: name.endsWith('dir'), asks: name.startsWith('-ok'), pending: [] };
      if (batch) execs.push(command);
      return action((entry, run) => run.command(command, entry));
    };
  }
  for (const [names, ignoreCase, what] of [[['-name'], false, 'base'], [['-iname'], true, 'base'], [['-path', '-wholename'], false, 'path'], [['-ipath', '-iwholename'], true, 'path'], [['-lname'], false, 'link'], [['-ilname'], true, 'link']]) {
    for (const name of names) {
      PRIMARIES[name] = () => {
        const test = globTest(value(name), ignoreCase);
        if (what === 'link') return async (entry) => entry.type === 'l' && test((await entry.details()).target ?? '');
        return what === 'base' ? (entry) => test(entry.base) : (entry) => test(entry.path);
      };
    }
  }
  for (const [name, ignoreCase] of [['-regex', false], ['-iregex', true]]) {
    PRIMARIES[name] = () => {
      const test = regexTest(value(name), regexType, ignoreCase);
      return (entry) => test(entry.path);
    };
  }
  for (const [letter, key] of [['a', 'x'], ['c', 'z'], ['m', 'y']]) {
    for (const [suffix, unit] of [['time', DAY], ['min', 60]]) {
      const name = `-${letter}${suffix}`;
      PRIMARIES[name] = () => {
        const test = aged(value(name), name, unit, options.now);
        return async (entry) => test((await entry.details()).times[key]);
      };
    }
  }
  for (const name of ['-mount', '-xdev', '-noleaf', '-warn', '-nowarn', '-ignore_readdir_race', '-noignore_readdir_race']) PRIMARIES[name] = () => yes;

  const primary = async (name) => {
    if (Object.hasOwn(PRIMARIES, name)) return PRIMARIES[name]();
    if (!name.startsWith('-newer')) return fail(`unknown predicate \`${name}'`);
    const match = /^-newer([aBcm])([aBcmt])$/.exec(name);
    if (!match) return fail(`invalid predicate \`${name}'`);
    const keys = { a: 'x', B: 'z', c: 'z', m: 'y' };
    const text = value(name);
    const reference = match[2] === 't' ? timeOf(text, gnuDateSeconds) : (await statOf(text)).times[keys[match[2]]];
    if (reference === null) fail(`I cannot figure out how to interpret ${gnuQuote(text)} as a date or time`);
    return async (entry) => (await entry.details()).times[keys[match[1]]] > reference;
  };

  const both = (left, right, stop) => async (entry, run) => {
    const matched = await left(entry, run);
    return Boolean(matched) === stop || run.quit ? matched : right(entry, run);
  };
  const beforeOperand = (operator) => {
    if (at >= args.length) fail(`expected an expression after '${operator}'`);
    if (args[at] === ')') fail(`expected an expression between '${operator}' and ')'`);
    if (BINARY.has(args[at])) fail(`invalid expression; you have used a binary operator '${args[at]}' with nothing before it.`);
  };

  const single = async () => {
    const word = args[at];
    if (word === '!' || word === '-not') {
      at += 1;
      beforeOperand(word);
      const inner = await single();
      return async (entry, run) => !(await inner(entry, run));
    }
    if (word === '(') {
      at += 1;
      if (args[at] === ')') fail('invalid expression; empty parentheses are not allowed.');
      if (at >= args.length) fail("invalid expression; I was expecting to find a ')' somewhere but did not see one.");
      const inner = await list();
      if (args[at] !== ')') fail("invalid expression; I was expecting to find a ')' somewhere but did not see one.");
      at += 1;
      return inner;
    }
    if (!word.startsWith('-') || word === '-') {
      const hinted = last !== null && (await statOf(word).then(() => true, () => false));
      fail(`paths must precede expression: \`${word}'${hinted ? `\nfind: possible unquoted pattern after predicate \`${last}'?` : ''}`);
    }
    const before = at;
    const test = await primary(word);
    last = at > before ? word : null;
    at += 1;
    return test;
  };
  const conjunction = async () => {
    let left = await single();
    while (at < args.length && args[at] !== ')' && args[at] !== '-o' && args[at] !== '-or' && args[at] !== ',') {
      if (args[at] === '-a' || args[at] === '-and') {
        const operator = args[at];
        at += 1;
        beforeOperand(operator);
      }
      left = both(left, await single(), false);
    }
    return left;
  };
  const disjunction = async () => {
    let left = await conjunction();
    while (args[at] === '-o' || args[at] === '-or') {
      const operator = args[at];
      at += 1;
      beforeOperand(operator);
      left = both(left, await conjunction(), true);
    }
    return left;
  };
  const list = async () => {
    let left = await disjunction();
    while (args[at] === ',') {
      at += 1;
      beforeOperand(',');
      const first = left;
      const second = await disjunction();
      left = async (entry, run) => {
        const matched = await first(entry, run);
        return run.quit ? matched : second(entry, run);
      };
    }
    return left;
  };

  let test = yes;
  if (at < args.length) {
    if (BINARY.has(args[at])) fail(`invalid expression; you have used a binary operator '${args[at]}' with nothing before it.`);
    if (args[at] === ')') fail("you have too many ')'");
    test = await list();
    if (args[at] === ')') fail("you have too many ')'");
  }
  if (deletes && prunes && !options.explicitDepth) fail('The -delete action automatically turns on -depth, but -prune does nothing when -depth is in effect.  If you want to carry on anyway, just explicitly use the -depth option.');
  return { test: acts ? test : both(test, (entry, run) => run.print(`${entry.path}\n`), false), execs };
};

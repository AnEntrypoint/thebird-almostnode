import { MERGED_VARIABLE } from './shell-order.js';
import { gnuQuote } from './shell-errors.js';
import { runDate } from './shell-date.js';
import { fraction, isoTime, zoneOf } from './shell-stat.js';

const STAMP = /^(\d{2}(?:\d{2})?)?(\d{2})(\d{2})(\d{2})(\d{2})(?:\.(\d{2}))?$/;
const TIMES = { atime: 'a', access: 'a', use: 'a', mtime: 'm', modify: 'm' };

const hint = (name) => `Try '${name} --help' for more information.\n`;

const stampMs = (text) => {
  const match = STAMP.exec(text);
  if (!match || text.length % 2 !== (text.includes('.') ? 1 : 0)) return null;
  const [, head, month, day, hour, minute, second = '0'] = match;
  const year = head === undefined ? new Date().getFullYear() : head.length === 4 ? Number(head) : Number(head) + (Number(head) < 69 ? 2000 : 1900);
  const date = new Date(year, Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
  const fits = date.getMonth() === Number(month) - 1 && date.getDate() === Number(day) && date.getHours() === Number(hour) && date.getMinutes() === Number(minute);
  return fits && Number(second) < 60 ? date.getTime() : null;
};

const dateMs = async (text, ctx) => {
  const env = Object.fromEntries(ctx.env ?? []);
  const shown = await runDate(['-d', text, '+%s'], env);
  return shown.exitCode === 0 && /^-?\d+\n$/.test(shown.stdout) ? Number(shown.stdout) * 1000 : null;
};

const streams = (ctx) => {
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const result = { stdout: '', stderr: '', exitCode: 0 };
  return {
    result,
    fail: (text, exitCode = 1) => {
      if (merged) result.stdout += text;
      else result.stderr += text;
      result.exitCode = exitCode;
    },
  };
};

const parseTouch = (args) => {
  const options = { which: new Set(), create: true, date: null, stamp: null, reference: null, operands: [] };
  const needs = (flag) => ({ error: `touch: option requires an argument -- '${flag}'\n${hint('touch')}` });
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      options.operands.push(...args.slice(at + 1));
      break;
    }
    const long = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (long) {
      const [, name, inline] = long;
      if (name === 'no-create') options.create = false;
      else if (name === 'no-dereference') continue;
      else if (name === 'date' || name === 'reference' || name === 'time') {
        const value = inline ?? args[++at];
        if (value === undefined) return { error: `touch: option '--${name}' requires an argument\n${hint('touch')}` };
        if (name === 'date') options.date = value;
        else if (name === 'reference') options.reference = value;
        else if (TIMES[value]) options.which.add(TIMES[value]);
        else return { error: `touch: invalid argument ${gnuQuote(value)} for '--time'\nValid arguments are:\n  - 'atime', 'access', 'use'\n  - 'mtime', 'modify'\n${hint('touch')}` };
      } else return { error: `touch: unrecognized option '${arg}'\n${hint('touch')}` };
      continue;
    }
    if (!arg.startsWith('-') || arg === '-') {
      options.operands.push(arg);
      continue;
    }
    for (let letter = 1; letter < arg.length; letter++) {
      const flag = arg[letter];
      if (flag === 'a' || flag === 'm') options.which.add(flag);
      else if (flag === 'c') options.create = false;
      else if (flag === 'f' || flag === 'h') continue;
      else if (flag === 'd' || flag === 't' || flag === 'r') {
        const value = arg.slice(letter + 1) || args[++at];
        if (value === undefined) return needs(flag);
        if (flag === 'd') options.date = value;
        else if (flag === 't') options.stamp = value;
        else options.reference = value;
        break;
      } else return { error: `touch: invalid option -- '${flag}'\n${hint('touch')}` };
    }
  }
  return options;
};

export const touchCommand = async (args, ctx) => {
  const options = parseTouch(args);
  if (options.error) return { stdout: '', stderr: options.error, exitCode: 1 };
  const { result, fail } = streams(ctx);
  if (!options.operands.length) {
    fail(`touch: missing file operand\n${hint('touch')}`);
    return result;
  }
  if (options.stamp !== null && (options.date !== null || options.reference !== null)) {
    fail(`touch: cannot specify times from more than one source\n${hint('touch')}`);
    return result;
  }
  const now = Date.now();
  let times = null;
  if (options.reference !== null) {
    const info = await ctx.fs.stat(ctx.fs.resolvePath(ctx.cwd, options.reference)).catch(() => null);
    if (!info) {
      fail(`touch: failed to get attributes of ${gnuQuote(options.reference)}: No such file or directory\n`);
      return result;
    }
    times = { a: info.atime?.getTime?.() ?? info.mtime.getTime(), m: info.mtime.getTime() };
  }
  if (options.stamp !== null) {
    const ms = stampMs(options.stamp);
    if (ms === null) {
      fail(`touch: invalid date format ${gnuQuote(options.stamp)}\n`);
      return result;
    }
    times = { a: ms, m: ms };
  }
  if (options.date !== null) {
    const ms = await dateMs(options.date, ctx);
    if (ms === null) {
      fail(`touch: invalid date format ${gnuQuote(options.date)}\n`);
      return result;
    }
    times = { a: ms, m: ms };
  }
  times ??= { a: now, m: now };
  const which = options.which.size ? options.which : new Set(['a', 'm']);
  for (const operand of options.operands) {
    const path = ctx.fs.resolvePath(ctx.cwd, operand);
    let info = await ctx.fs.stat(path).catch(() => null);
    if (!info) {
      if (!options.create) continue;
      try {
        await ctx.fs.writeFile(path, '');
      } catch (error) {
        fail(`touch: cannot touch ${gnuQuote(operand)}: ${error?.code === 'EISDIR' ? 'Is a directory' : error?.code === 'ENOTDIR' ? 'Not a directory' : 'No such file or directory'}\n`);
        continue;
      }
      info = await ctx.fs.stat(path);
    }
    const atime = which.has('a') ? times.a : info.atime?.getTime?.() ?? info.mtime.getTime();
    const mtime = which.has('m') ? times.m : info.mtime.getTime();
    await ctx.fs.utimes(path, new Date(atime), new Date(mtime));
  }
  return result;
};

export const referenceDate = async (args, ctx) => {
  const at = args.findIndex((arg) => arg === '-r' || arg === '--reference' || arg.startsWith('--reference=') || /^-r./.test(arg));
  if (at === -1) return { args };
  const arg = args[at];
  const inline = arg.startsWith('--reference=') ? arg.slice('--reference='.length) : /^-r./.test(arg) ? arg.slice(2) : null;
  const file = inline ?? args[at + 1];
  if (file === undefined) return { error: { stdout: '', stderr: `date: option requires an argument -- 'r'\n${hint('date')}`, exitCode: 1 } };
  const info = await ctx.fs.stat(ctx.fs.resolvePath(ctx.cwd, file)).catch(() => null);
  if (!info) return { error: { stdout: '', stderr: `date: ${file}: No such file or directory\n`, exitCode: 1 } };
  const rest = [...args.slice(0, at), ...args.slice(at + (inline === null ? 2 : 1))];
  return { args: ['-d', `@${Math.floor(info.mtime.getTime() / 1000)}`, ...rest] };
};

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STYLES = new Set(['full-iso', 'long-iso', 'iso', 'locale']);
const RECENT_MS = 15778476000;
const two = (value) => String(value).padStart(2, '0');

export const strftime = (format, ms) => {
  const date = new Date(ms);
  const day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 1)) / 86400000) + 1;
  const hours12 = date.getHours() % 12 || 12;
  const offset = zoneOf(date);
  const codes = {
    Y: () => String(date.getFullYear()), y: () => two(date.getFullYear() % 100), C: () => two(Math.floor(date.getFullYear() / 100)),
    m: () => two(date.getMonth() + 1), d: () => two(date.getDate()), e: () => String(date.getDate()).padStart(2, ' '),
    H: () => two(date.getHours()), k: () => String(date.getHours()).padStart(2, ' '), I: () => two(hours12), l: () => String(hours12).padStart(2, ' '),
    M: () => two(date.getMinutes()), S: () => two(date.getSeconds()), N: () => fraction(ms), s: () => String(Math.floor(ms / 1000)),
    b: () => MONTH_NAMES[date.getMonth()].slice(0, 3), h: () => MONTH_NAMES[date.getMonth()].slice(0, 3), B: () => MONTH_NAMES[date.getMonth()],
    a: () => DAY_NAMES[date.getDay()].slice(0, 3), A: () => DAY_NAMES[date.getDay()], u: () => String(date.getDay() || 7), w: () => String(date.getDay()),
    j: () => String(day).padStart(3, '0'), p: () => (date.getHours() < 12 ? 'AM' : 'PM'), P: () => (date.getHours() < 12 ? 'am' : 'pm'),
    z: () => offset, Z: () => (offset === '+0000' ? 'UTC' : offset), n: () => '\n', t: () => '\t', '%': () => '%',
  };
  codes.F = () => `${codes.Y()}-${codes.m()}-${codes.d()}`;
  codes.T = () => `${codes.H()}:${codes.M()}:${codes.S()}`;
  codes.R = () => `${codes.H()}:${codes.M()}`;
  codes.D = () => `${codes.m()}/${codes.d()}/${codes.y()}`;
  return format.replace(/%([-_0^#]?)(\d*)(.)/g, (whole, flag, width, code) => (codes[code] ? codes[code]() : whole));
};

export const lsTimeStyle = (style) => {
  if (style.startsWith('+')) return style;
  const plain = style.replace(/^posix-/, '');
  if (!STYLES.has(plain)) return null;
  return style.startsWith('posix-') ? 'locale' : plain;
};

export const lsStamp = (ms, style, now = Date.now()) => {
  const recent = ms <= now && ms > now - RECENT_MS;
  if (style === 'full-iso') return isoTime(ms);
  if (style === 'long-iso') return strftime('%Y-%m-%d %H:%M', ms);
  if (style === 'iso') return recent ? strftime('%m-%d %H:%M', ms) : strftime('%Y-%m-%d ', ms);
  if (style.startsWith('+')) {
    const [old, fresh = old] = style.slice(1).split('\n');
    return strftime(recent ? fresh : old, ms);
  }
  return recent ? strftime('%b %e %H:%M', ms) : strftime('%b %e  %Y', ms);
};

export const timeStyleError = (style) => ({
  stdout: '',
  stderr: `ls: invalid argument ${gnuQuote(style)} for 'time style'\nValid arguments are:\n  - [posix-]full-iso\n  - [posix-]long-iso\n  - [posix-]iso\n  - [posix-]locale\n  - +FORMAT (e.g., +%H:%M) for a 'date'-style format\nTry 'ls --help' for more information.\n`,
  exitCode: 2,
});

const PRESERVED = { mode: ['mode'], timestamps: ['timestamps'], ownership: [], links: [], context: [], xattr: [], all: ['mode', 'timestamps'] };

const copyOptions = (args) => {
  const options = { args: [], preserve: new Set(), operands: [], error: null };
  let ended = false;
  for (const arg of args) {
    if (ended || !arg.startsWith('-') || arg === '-') {
      options.args.push(arg);
      options.operands.push(arg);
      continue;
    }
    if (arg === '--') {
      ended = true;
      options.args.push(arg);
    } else if (arg === '--archive') {
      options.args.push('-R');
      for (const kind of PRESERVED.all) options.preserve.add(kind);
    } else if (arg === '--preserve' || arg.startsWith('--preserve=')) {
      for (const name of arg === '--preserve' ? ['mode', 'ownership', 'timestamps'] : arg.slice('--preserve='.length).split(',')) {
        if (!PRESERVED[name]) return { ...options, error: { stdout: '', stderr: `cp: invalid argument ${gnuQuote(name)} for '--preserve'\nValid arguments are:\n  - 'mode'\n  - 'timestamps'\n  - 'ownership'\n  - 'links'\n  - 'context'\n  - 'xattr'\n  - 'all'\n${hint('cp')}`, exitCode: 1 } };
        for (const kind of PRESERVED[name]) options.preserve.add(kind);
      }
    } else if (arg.startsWith('--')) options.args.push(arg);
    else {
      if (/[ap]/.test(arg)) for (const kind of PRESERVED.all) options.preserve.add(kind);
      const rest = arg.replace('a', 'R').replace(/p/g, '');
      if (rest !== '-') options.args.push(rest);
    }
  }
  return options;
};

const pairsOf = async (fs, source, target, pairs) => {
  const info = await fs.lstat(source).catch(() => null);
  if (!info || info.isSymbolicLink) return pairs;
  pairs.push({ source, target, info, existed: Boolean(await fs.lstat(target).catch(() => null)) });
  if (info.isDirectory) {
    for (const name of await fs.readdir(source).catch(() => [])) await pairsOf(fs, `${source}/${name}`, `${target}/${name}`, pairs);
  }
  return pairs;
};

export const copyAttributes = (umaskVariable) => (name, execute) => {
  if (name !== 'cp') return execute;
  return async (args, ctx) => {
    if (args.includes('--help') || args.includes('--version')) return execute(args, ctx);
    const options = copyOptions(args);
    if (options.error) return options.error;
    if (options.operands.length < 2) return execute(options.args, ctx);
    const sources = options.operands.slice(0, -1);
    const target = ctx.fs.resolvePath(ctx.cwd, options.operands.at(-1));
    const intoDirectory = (await ctx.fs.stat(target).catch(() => null))?.isDirectory;
    const planned = [];
    for (const source of sources) {
      const from = ctx.fs.resolvePath(ctx.cwd, source);
      const to = intoDirectory ? `${target === '/' ? '' : target}/${from.split('/').filter(Boolean).at(-1) ?? ''}` : target;
      if (from !== to) planned.push(...(await pairsOf(ctx.fs, from, to, [])));
    }
    const done = await execute(options.args, ctx);
    const mask = Number.parseInt(ctx.env.get(umaskVariable) ?? '022', 8);
    for (const pair of planned.reverse()) {
      if (!(await ctx.fs.lstat(pair.target).catch(() => null))) continue;
      const mode = pair.info.mode & 0o7777;
      if (options.preserve.has('mode')) await ctx.fs.chmod(pair.target, mode);
      else if (!pair.existed) await ctx.fs.chmod(pair.target, mode & ~mask);
      if (options.preserve.has('timestamps')) await ctx.fs.utimes(pair.target, pair.info.atime ?? pair.info.mtime, pair.info.mtime);
    }
    return done;
  };
};

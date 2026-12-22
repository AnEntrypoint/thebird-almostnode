import { MERGED_VARIABLE } from './shell-order.js';
import { gnuQuote } from './shell-errors.js';
import { runDate } from './shell-date.js';
import { fraction, isoTime, zoneOf } from './shell-stat.js';
import { clockOf } from './zoned-date.js';
import { MISSING, look, reasonOf } from './shell-paths.js';

const STAMP = /^(\d{2}(?:\d{2})?)?(\d{2})(\d{2})(\d{2})(\d{2})(?:\.(\d{2}))?$/;
const TIMES = { atime: 'a', access: 'a', use: 'a', mtime: 'm', modify: 'm' };

const hint = (name) => `Try '${name} --help' for more information.\n`;

const stampMs = (text, Clock) => {
  const match = STAMP.exec(text);
  if (!match || text.length % 2 !== (text.includes('.') ? 1 : 0)) return null;
  const [, head, month, day, hour, minute, second = '0'] = match;
  const year = head === undefined ? new Clock().getFullYear() : head.length === 4 ? Number(head) : Number(head) + (Number(head) < 69 ? 2000 : 1900);
  const date = new Clock(year, Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
  const fits = date.getMonth() === Number(month) - 1 && date.getDate() === Number(day) && date.getHours() === Number(hour) && date.getMinutes() === Number(minute);
  return fits && Number(second) < 60 ? date.getTime() : null;
};

const dateMs = async (text, ctx) => {
  const env = Object.fromEntries(ctx.env ?? []);
  const shown = await runDate(['-d', text, '+%s %N'], env);
  const match = /^(-?\d+) (\d{9})\n$/.exec(shown.stdout);
  return shown.exitCode === 0 && match ? Number(match[1]) * 1000 + Math.floor(Number(match[2]) / 1e6) : null;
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
  const options = { which: new Set(), create: true, links: false, date: null, stamp: null, reference: null, operands: [] };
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
      else if (name === 'no-dereference') options.links = true;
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
      else if (flag === 'h') options.links = true;
      else if (flag === 'f') continue;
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
    const ms = stampMs(options.stamp, clockOf(ctx.env));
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
    let { info, reason } = await look(ctx, operand, { follow: !options.links });
    if (!info) {
      if (options.links && options.create) fail(`touch: setting times of ${gnuQuote(operand)}: ${reason}\n`);
      if (!options.create || options.links) continue;
      try {
        if (reason !== MISSING || /.\/$/.test(operand)) throw new Error(reason);
        await ctx.fs.writeFile(path, '');
      } catch (error) {
        fail(`touch: cannot touch ${gnuQuote(operand)}: ${reasonOf(error)}\n`);
        continue;
      }
      info = await ctx.fs.stat(path);
    }
    const atime = which.has('a') ? times.a : info.atime?.getTime?.() ?? info.mtime.getTime();
    const mtime = which.has('m') ? times.m : info.mtime.getTime();
    await ctx.fs[info.isSymbolicLink ? 'lutimes' : 'utimes'](path, new Date(atime), new Date(mtime));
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
  const ms = info.mtime.getTime();
  return { args: ['-d', `@${Math.floor(ms / 1000)}.${String(((ms % 1000) + 1000) % 1000).padStart(3, '0')}`, ...rest] };
};

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STYLES = new Set(['full-iso', 'long-iso', 'iso', 'locale']);
const RECENT_MS = 15778476000;
const two = (value) => String(value).padStart(2, '0');

export const strftime = (format, ms, Clock = Date) => {
  const date = new Clock(ms);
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

export const lsStamp = (ms, style, now = Date.now(), Clock = Date) => {
  const recent = ms <= now && ms > now - RECENT_MS;
  if (style === 'full-iso') return isoTime(ms, Clock);
  if (style === 'long-iso') return strftime('%Y-%m-%d %H:%M', ms, Clock);
  if (style === 'iso') return recent ? strftime('%m-%d %H:%M', ms, Clock) : strftime('%Y-%m-%d ', ms, Clock);
  if (style.startsWith('+')) {
    const [old, fresh = old] = style.slice(1).split('\n');
    return strftime(recent ? fresh : old, ms, Clock);
  }
  return recent ? strftime('%b %e %H:%M', ms, Clock) : strftime('%b %e  %Y', ms, Clock);
};

export const timeStyleError = (style) => ({
  stdout: '',
  stderr: `ls: invalid argument ${gnuQuote(style)} for 'time style'\nValid arguments are:\n  - [posix-]full-iso\n  - [posix-]long-iso\n  - [posix-]iso\n  - [posix-]locale\n  - +FORMAT (e.g., +%H:%M) for a 'date'-style format\nTry 'ls --help' for more information.\n`,
  exitCode: 2,
});

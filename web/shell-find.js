import { USER, describe, fraction, modeText, zoneOf } from './shell-stat.js';
import { clockOf, zoneOf as zoneNamed } from './zoned-date.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ESCAPES = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\' };
const DIRECTIVE = /^([-+ #0]*)(\d*)(?:\.(\d*))?/;
const NUMERIC = new Set(['d', 'm', 'S']);
const TIMES = { a: 'x', A: 'x', c: 'z', C: 'z', t: 'y', T: 'y' };

const pad = (value, width = 2) => String(value).padStart(width, '0');

const yearDay = (date) => Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 1)) / 86400000);

const isoWeek = (date) => {
  const day = (date.getDay() + 6) % 7;
  const thursday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - day + 3);
  return { year: thursday.getFullYear(), week: Math.floor(yearDay(thursday) / 7) + 1 };
};

const zoneName = (date, env) => new Intl.DateTimeFormat('en-US', { timeZone: zoneNamed(env), timeZoneName: 'short' }).formatToParts(date).find((part) => part.type === 'timeZoneName')?.value ?? 'UTC';

const clock = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

const ctimeText = (ms, Clock) => {
  const date = new Clock(ms);
  return `${DAYS[date.getDay()].slice(0, 3)} ${MONTHS[date.getMonth()].slice(0, 3)} ${String(date.getDate()).padStart(2)} ${clock(date)}.${fraction(ms)}0 ${date.getFullYear()}`;
};

const timePart = (ms, letter, env) => {
  const date = new (clockOf(env))(ms);
  const exact = `.${fraction(ms)}0`;
  const hour12 = date.getHours() % 12 || 12;
  switch (letter) {
    case 'a': return DAYS[date.getDay()].slice(0, 3);
    case 'A': return DAYS[date.getDay()];
    case 'b': case 'h': return MONTHS[date.getMonth()].slice(0, 3);
    case 'B': return MONTHS[date.getMonth()];
    case 'c': return `${DAYS[date.getDay()].slice(0, 3)} ${MONTHS[date.getMonth()].slice(0, 3)} ${String(date.getDate()).padStart(2)} ${clock(date)} ${date.getFullYear()}`;
    case 'C': return pad(Math.floor(date.getFullYear() / 100));
    case 'd': return pad(date.getDate());
    case 'D': case 'x': return `${pad(date.getMonth() + 1)}/${pad(date.getDate())}/${pad(date.getFullYear() % 100)}`;
    case 'e': return String(date.getDate()).padStart(2);
    case 'F': return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    case 'g': return pad(isoWeek(date).year % 100);
    case 'G': return String(isoWeek(date).year);
    case 'H': return pad(date.getHours());
    case 'I': return pad(hour12);
    case 'j': return pad(yearDay(date) + 1, 3);
    case 'k': return String(date.getHours()).padStart(2);
    case 'l': return String(hour12).padStart(2);
    case 'm': return pad(date.getMonth() + 1);
    case 'M': return pad(date.getMinutes());
    case 'n': return '\n';
    case 'p': return date.getHours() < 12 ? 'AM' : 'PM';
    case 'r': return `${pad(hour12)}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${date.getHours() < 12 ? 'AM' : 'PM'}`;
    case 'R': return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    case 's': return String(Math.floor(ms / 1000));
    case 'S': return `${pad(date.getSeconds())}${exact}`;
    case 't': return '\t';
    case 'T': case 'X': return `${clock(date)}${exact}`;
    case 'u': return String(date.getDay() || 7);
    case 'U': return pad(Math.floor((yearDay(date) + 7 - date.getDay()) / 7));
    case 'V': return pad(isoWeek(date).week);
    case 'w': return String(date.getDay());
    case 'W': return pad(Math.floor((yearDay(date) + 7 - ((date.getDay() + 6) % 7)) / 7));
    case 'y': return pad(date.getFullYear() % 100);
    case 'Y': return String(date.getFullYear());
    case 'z': return zoneOf(date);
    case 'Z': return zoneName(date, env);
    case '@': return `${Math.floor(ms / 1000)}${exact}`;
    case '+': return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}+${clock(date)}${exact}`;
    default: return `%${letter}`;
  }
};

export const compileFormat = (format) => {
  const pieces = [];
  const warnings = [];
  let text = '';
  const flush = () => {
    if (text) pieces.push({ text });
    text = '';
  };
  for (let at = 0; at < format.length; at++) {
    const char = format[at];
    if (char === '\\') {
      const next = format[at + 1];
      if (next === undefined) {
        text += '\\';
        continue;
      }
      const octal = format.slice(at + 1).match(/^[0-7]{1,3}/);
      if (octal) {
        text += String.fromCharCode(parseInt(octal[0], 8) & 0xff);
        at += octal[0].length;
      } else if (next === 'c') {
        flush();
        pieces.push({ stop: true });
        at++;
      } else if (next in ESCAPES) {
        text += ESCAPES[next];
        at++;
      } else {
        warnings.push(`find: warning: unrecognized escape \`\\${next}'\n`);
        text += `\\${next}`;
        at++;
      }
      continue;
    }
    if (char !== '%') {
      text += char;
      continue;
    }
    if (at + 1 >= format.length) return { error: 'find: error: % at end of format string\n' };
    if (format[at + 1] === '%') {
      text += '%';
      at++;
      continue;
    }
    const [spec, flags, width, precision] = format.slice(at + 1).match(DIRECTIVE);
    let end = at + 1 + spec.length;
    if (end >= format.length) return { error: 'find: error: % at end of format string\n' };
    const code = format[end];
    let time = null;
    if (code in TIMES && code === code.toUpperCase()) {
      if (end + 1 >= format.length) return { error: 'find: error: % at end of format string\n' };
      time = format[++end];
    }
    flush();
    if (code === '%') pieces.push({ text: `%${spec}` });
    else if (!/[aAbcCdDfFgGhHiklmMnpPsStTuUyYZ]/.test(code)) {
      warnings.push(`find: warning: unrecognized format directive \`%${code}'\n`);
      pieces.push({ text: `%${format.slice(at + 1, end + 1)}` });
    } else pieces.push({ code, time, flags, width, precision });
    at = end;
  }
  flush();
  return { pieces, warnings };
};

const shown = (text, { flags, width, precision }) => {
  const cut = precision === undefined || precision === '' ? text : text.slice(0, Number(precision));
  const span = Number(width || 0);
  return flags.includes('-') ? cut.padEnd(span) : cut.padStart(span);
};

const numeric = (value, piece, base = 10) => {
  const { flags, width } = piece;
  const span = Number(width || 0);
  let text = typeof value === 'number' ? Math.abs(value).toString(base) : value;
  if (base === 8 && flags.includes('#') && !text.startsWith('0')) text = `0${text}`;
  const sign = typeof value === 'number' && base === 10 ? (value < 0 ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '') : '';
  if (flags.includes('-')) return `${sign}${text}`.padEnd(span);
  if (flags.includes('0')) return `${sign}${text.padStart(span - sign.length, '0')}`;
  return `${sign}${text}`.padStart(span);
};

const sparseness = (blocks, size) => {
  if (size === 0) return '1';
  return String(Number(((blocks * 512) / size).toPrecision(6)));
};

export const typeOf = (info) => (info === null ? 'N' : info.isSymbolicLink ? 'l' : info.isDirectory ? 'd' : info.isCharacterDevice ? 'c' : 'f');

export const baseName = (path) => {
  if (/^\/+$/.test(path)) return '/';
  const trailing = path.match(/\/*$/)[0];
  const trimmed = path.slice(0, path.length - trailing.length);
  return trimmed.slice(trimmed.lastIndexOf('/') + 1) + trailing;
};

const leading = (path) => {
  let end = path.length - 1;
  while (end >= 0 && path[end] === '/') end--;
  const trimmed = end > 0 && end < path.length - 1 ? path.slice(0, end + 1) : path;
  const slash = trimmed.lastIndexOf('/');
  return slash === -1 ? '.' : trimmed.slice(0, slash);
};

export const renderFormat = async (ctx, pieces, record, problems) => {
  const full = ctx.fs.resolvePath(ctx.cwd, record.path);
  let entry;
  const known = async () => {
    entry ??= (await describe(ctx, full, record.path, record.followed === true)) ?? { info: { mode: 0 }, size: 0, links: 0, blocks: 0, ino: 0, device: [0, 0], times: { x: 0, y: 0, z: 0 }, target: null };
    return entry;
  };
  let out = '';
  for (const piece of pieces) {
    if (piece.stop) return out;
    if (piece.text !== undefined) {
      out += piece.text;
      continue;
    }
    const { code } = piece;
    if (code === 'd') out += numeric(record.depth, piece);
    else if (code === 'p') out += shown(record.path, piece);
    else if (code === 'P') out += shown(record.relative, piece);
    else if (code === 'f') out += shown(baseName(record.path), piece);
    else if (code === 'h') out += shown(leading(record.path), piece);
    else if (code === 'H') out += shown(record.start, piece);
    else if (code === 'F') out += shown('tmpfs', piece);
    else if (code === 'g' || code === 'u') out += shown(USER.name, piece);
    else if (code === 'G' || code === 'U') out += shown(String(USER.id), piece);
    else if (code === 'Z') problems.push(`getfilecon failed: '${record.path}': No data available`);
    else {
      const one = await known();
      const { info } = one;
      if (code === 'y') out += shown(typeOf(info), piece);
      else if (code === 'Y') out += shown(info.isSymbolicLink ? typeOf((await ctx.fs.stat(full).catch(() => null)) ?? null) : typeOf(info), piece);
      else if (code === 'm') out += numeric(info.mode & 0o7777, piece, 8);
      else if (code === 'M') out += shown(modeText(info), piece);
      else if (code === 'n') out += shown(String(one.links), piece);
      else if (code === 's') out += shown(String(one.size), piece);
      else if (code === 'b') out += shown(String(one.blocks), piece);
      else if (code === 'k') out += shown(String(one.blocks / 2), piece);
      else if (code === 'S') out += numeric(sparseness(one.blocks, one.size), piece);
      else if (code === 'i') out += shown(String(one.ino), piece);
      else if (code === 'D') out += shown(String(one.device[0] * 256 + one.device[1]), piece);
      else if (code === 'l') out += shown(one.target ?? '', piece);
      else {
        const ms = one.times[TIMES[code]];
        out += shown(piece.time === null ? ctimeText(ms, clockOf(ctx.env)) : timePart(ms, piece.time, ctx.env), piece);
      }
    }
  }
  return out;
};

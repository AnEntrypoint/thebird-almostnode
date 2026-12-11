import { posix } from '../shims/path.js';
import { errorText } from './io.js';

const decoder = new TextDecoder();
const encoder = new TextEncoder();

export const decode = (bytes) => decoder.decode(bytes);
export const encode = (text) => encoder.encode(text);

export const abs = (ctx, path) => posix.resolve(ctx.cwd, path);

export const readBytes = (ctx, path) => ctx.fs.readFileSync(abs(ctx, path));

export const readText = (ctx, path) => decode(readBytes(ctx, path));

export const statOf = (ctx, path, follow = true) => {
  try {
    return follow ? ctx.fs.statSync(abs(ctx, path), { throwIfNoEntry: false }) : ctx.fs.lstatSync(abs(ctx, path), { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
};

export const complain = (ctx, name, path, error) => {
  ctx.stderr(`${name}: ${path}: ${errorText(error)}\n`);
};

export const usage = (ctx, name, message) => {
  ctx.stderr(`${name}: ${message}\n`);
  return 2;
};

export const parseOpts = (argv, spec) => {
  const flags = spec.flags ?? '';
  const withArg = spec.args ?? '';
  const long = spec.long ?? {};
  const opts = {};
  const lists = {};
  const rest = [];
  const put = (key, value) => {
    opts[key] = value;
    if (value !== true) (lists[key] ??= []).push(value);
  };
  let done = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (done || a === '-' || !a.startsWith('-') || a === '') {
      if (!done && spec.permute === false && !a.startsWith('-')) done = true;
      rest.push(a);
      continue;
    }
    if (a === '--') {
      done = true;
      continue;
    }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const key = eq < 0 ? a : a.slice(0, eq);
      let target = long[key];
      if (target === undefined) {
        const matches = Object.keys(long).filter((candidate) => candidate.startsWith(key));
        if (matches.length === 1) target = long[matches[0]];
      }
      if (target === undefined) return { error: `unrecognized option '${key}'` };
      if (target.endsWith(':')) {
        const letter = target.slice(0, -1);
        const value = eq >= 0 ? a.slice(eq + 1) : argv[++i];
        if (value === undefined) return { error: `option '${key}' requires an argument` };
        put(letter, value);
      } else put(target, true);
      continue;
    }
    if (spec.numeric && /^-\d+$/.test(a)) {
      put(spec.numeric, a.slice(1));
      continue;
    }
    for (let k = 1; k < a.length; k++) {
      const ch = a[k];
      if (withArg.includes(ch)) {
        const value = k + 1 < a.length ? a.slice(k + 1) : argv[++i];
        if (value === undefined) return { error: `option requires an argument -- '${ch}'` };
        put(ch, value);
        break;
      }
      if (flags.includes(ch)) put(ch, true);
      else return { error: `invalid option -- '${ch}'` };
    }
  }
  return { opts, lists, rest };
};

export const parseOrFail = (ctx, name, spec) => {
  const parsed = parseOpts(ctx.argv, spec);
  if (parsed.error) {
    ctx.stderr(`${name}: ${parsed.error}\n`);
    return null;
  }
  return parsed;
};

export const splitLines = (text) => {
  if (text === '') return [];
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

export const joinLines = (lines) => (lines.length ? lines.join('\n') + '\n' : '');

export const gatherInputs = (ctx, name, files, { binary = false } = {}) => {
  const inputs = [];
  let status = 0;
  const list = files.length ? files : ['-'];
  for (const file of list) {
    if (file === '-') {
      inputs.push({ name: '-', text: ctx.stdin });
      continue;
    }
    try {
      const info = statOf(ctx, file);
      if (info?.isDirectory()) {
        ctx.stderr(`${name}: ${file}: Is a directory\n`);
        status = 1;
        continue;
      }
      const bytes = readBytes(ctx, file);
      inputs.push({ name: file, text: binary ? bytes : decode(bytes) });
    } catch (error) {
      complain(ctx, name, file, error);
      status = 1;
    }
  }
  return { inputs, status };
};

const CLASS_MAP = {
  alpha: 'a-zA-Z',
  digit: '0-9',
  alnum: 'a-zA-Z0-9',
  upper: 'A-Z',
  lower: 'a-z',
  space: ' \\t\\n\\r\\f\\v',
  blank: ' \\t',
  punct: '!-\\/:-@\\[-`{-~',
  print: ' -~',
  graph: '!-~',
  cntrl: '\\x00-\\x1f\\x7f',
  xdigit: '0-9A-Fa-f',
  word: 'A-Za-z0-9_',
};

const readBracket = (pattern, i) => {
  let j = i + 1;
  let out = '[';
  if (pattern[j] === '^' || pattern[j] === '!') {
    out += '^';
    j++;
  }
  let first = true;
  for (; j < pattern.length; j++) {
    const c = pattern[j];
    if (c === ']' && !first) return { source: out + ']', end: j };
    first = false;
    if (c === '[' && pattern[j + 1] === ':') {
      const close = pattern.indexOf(':]', j + 2);
      if (close > 0 && CLASS_MAP[pattern.slice(j + 2, close)]) {
        out += CLASS_MAP[pattern.slice(j + 2, close)];
        j = close + 1;
        continue;
      }
    }
    if (c === '\\') out += '\\\\';
    else if (c === '[') out += '\\[';
    else if (c === ']') out += '\\]';
    else if (c === '^' && out.endsWith('[')) out += '\\^';
    else out += c;
  }
  return null;
};

export const posixRegexSource = (pattern, { extended = false } = {}) => {
  let out = '';
  const n = pattern.length;
  let atStart = true;
  for (let i = 0; i < n; i++) {
    const c = pattern[i];
    const startContext = atStart;
    atStart = false;
    if (c === '[') {
      const b = readBracket(pattern, i);
      if (b) {
        out += b.source;
        i = b.end;
      } else out += '\\[';
      continue;
    }
    if (c === '\\') {
      const d = pattern[i + 1];
      if (d === undefined) {
        out += '\\\\';
        continue;
      }
      i++;
      if (!extended && '(){}|+?'.includes(d)) {
        out += d;
        if (d === '(' || d === '|') atStart = true;
      } else if (d === '<') out += '\\b(?=\\w)';
      else if (d === '>') out += '\\b(?<=\\w)';
      else if (d === '`') out += '^';
      else if (d === "'") out += '$';
      else if (/[1-9]/.test(d)) out += '\\' + d;
      else if ('wWsSbB'.includes(d)) out += '\\' + d;
      else if (d === 'n') out += '\\n';
      else if (d === 't') out += '\\t';
      else out += d.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
      continue;
    }
    if (extended) {
      if (c === '(' || c === '|') atStart = true;
      if (c === '{' && !/^\{\d*(,\d*)?\}/.test(pattern.slice(i))) out += '\\{';
      else if (c === '}' && !/\{\d*(,\d*)?$/.test(out)) out += '\\}';
      else out += c;
      continue;
    }
    if ('(){}|+?'.includes(c)) out += '\\' + c;
    else if (c === '*' && startContext) out += '\\*';
    else if (c === '^' && !startContext) out += '\\^';
    else if (c === '$' && i !== n - 1 && !pattern.startsWith('\\)', i + 1) && !pattern.startsWith('\\|', i + 1)) out += '\\$';
    else out += c;
  }
  return out;
};

export const compileRegex = (pattern, { extended = false, ignoreCase = false, global = false, fixed = false, word = false, line = false } = {}) => {
  let source = fixed ? pattern.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') : posixRegexSource(pattern, { extended });
  if (word) source = `(?<![A-Za-z0-9_])(?:${source})(?![A-Za-z0-9_])`;
  if (line) source = `^(?:${source})$`;
  return new RegExp(source, (ignoreCase ? 'i' : '') + (global ? 'g' : ''));
};

export const globRegex = (pattern) => {
  let out = '^';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') out += '.*';
    else if (c === '?') out += '.';
    else if (c === '[') {
      const b = readBracket(pattern, i);
      if (b) {
        out += b.source;
        i = b.end;
      } else out += '\\[';
    } else if (c === '\\' && i + 1 < pattern.length) out += pattern[++i].replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
    else out += c.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
  }
  return new RegExp(out + '$', 's');
};

export const formatDate = (date, format, utc = true) => {
  const get = {
    Y: () => (utc ? date.getUTCFullYear() : date.getFullYear()),
    m: () => (utc ? date.getUTCMonth() : date.getMonth()) + 1,
    d: () => (utc ? date.getUTCDate() : date.getDate()),
    H: () => (utc ? date.getUTCHours() : date.getHours()),
    M: () => (utc ? date.getUTCMinutes() : date.getMinutes()),
    S: () => (utc ? date.getUTCSeconds() : date.getSeconds()),
    w: () => (utc ? date.getUTCDay() : date.getDay()),
  };
  const two = (n) => String(n).padStart(2, '0');
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const yday = () => {
    const start = Date.UTC(get.Y(), 0, 1);
    const now = Date.UTC(get.Y(), get.m() - 1, get.d());
    return Math.floor((now - start) / 86400000) + 1;
  };
  const table = {
    Y: () => String(get.Y()),
    y: () => two(get.Y() % 100),
    C: () => two(Math.floor(get.Y() / 100)),
    m: () => two(get.m()),
    d: () => two(get.d()),
    e: () => String(get.d()).padStart(2, ' '),
    H: () => two(get.H()),
    I: () => two(get.H() % 12 || 12),
    M: () => two(get.M()),
    S: () => two(get.S()),
    p: () => (get.H() < 12 ? 'AM' : 'PM'),
    P: () => (get.H() < 12 ? 'am' : 'pm'),
    A: () => days[get.w()],
    a: () => days[get.w()].slice(0, 3),
    B: () => months[get.m() - 1],
    b: () => months[get.m() - 1].slice(0, 3),
    h: () => months[get.m() - 1].slice(0, 3),
    j: () => String(yday()).padStart(3, '0'),
    u: () => String(get.w() || 7),
    w: () => String(get.w()),
    s: () => String(Math.floor(date.getTime() / 1000)),
    N: () => String((date.getTime() % 1000) * 1000000).padStart(9, '0'),
    Z: () => (utc ? 'UTC' : 'UTC'),
    z: () => '+0000',
    n: () => '\n',
    t: () => '\t',
    '%': () => '%',
  };
  table.F = () => `${table.Y()}-${table.m()}-${table.d()}`;
  table.T = () => `${table.H()}:${table.M()}:${table.S()}`;
  table.D = () => `${table.m()}/${table.d()}/${table.y()}`;
  table.R = () => `${table.H()}:${table.M()}`;
  table.r = () => `${table.I()}:${table.M()}:${table.S()} ${table.p()}`;
  table.c = () => `${table.a()} ${table.b()} ${table.e()} ${table.T()} ${table.Y()}`;
  table.x = () => table.D();
  table.X = () => table.T();
  return format.replace(/%([-_0^#]?)([A-Za-z%])/g, (all, flag, ch) => {
    const fn = table[ch];
    if (!fn) return all;
    let text = fn();
    if (flag === '-') text = text.replace(/^[0 ]+(?=.)/, '');
    else if (flag === '_') text = text.replace(/^0+(?=.)/, (zeros) => ' '.repeat(zeros.length));
    else if (flag === '^') text = text.toUpperCase();
    return text;
  });
};

export const parseDate = (text, now = new Date()) => {
  const t = text.trim();
  if (t === '' || t === 'now') return now;
  if (/^@-?\d+(\.\d+)?$/.test(t)) return new Date(Number(t.slice(1)) * 1000);
  const rel = /^([+-]?\d+)\s*(second|sec|minute|min|hour|day|week|month|year)s?(\s+ago)?$/i.exec(t);
  if (rel) {
    const n = Number(rel[1]) * (rel[3] ? -1 : 1);
    const unit = rel[2].toLowerCase();
    const d = new Date(now.getTime());
    if (unit.startsWith('sec')) d.setUTCSeconds(d.getUTCSeconds() + n);
    else if (unit.startsWith('min')) d.setUTCMinutes(d.getUTCMinutes() + n);
    else if (unit === 'hour') d.setUTCHours(d.getUTCHours() + n);
    else if (unit === 'day') d.setUTCDate(d.getUTCDate() + n);
    else if (unit === 'week') d.setUTCDate(d.getUTCDate() + 7 * n);
    else if (unit === 'month') d.setUTCMonth(d.getUTCMonth() + n);
    else d.setUTCFullYear(d.getUTCFullYear() + n);
    return d;
  }
  if (t === 'yesterday') return new Date(now.getTime() - 86400000);
  if (t === 'tomorrow') return new Date(now.getTime() + 86400000);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(t);
  if (iso && !iso[7]) return new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), Number(iso[4] ?? 0), Number(iso[5] ?? 0), Number(iso[6] ?? 0)));
  const parsed = new Date(t);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const humanSize = (bytes, { si = false } = {}) => {
  const base = si ? 1000 : 1024;
  if (bytes < base) return String(bytes);
  const units = ['K', 'M', 'G', 'T', 'P'];
  let value = bytes;
  let unit = -1;
  while (value >= base && unit < units.length - 1) {
    value /= base;
    unit++;
  }
  const text = value < 10 ? (Math.ceil(value * 10) / 10).toFixed(1) : String(Math.ceil(value));
  return text.replace(/\.0$/, '') + units[unit];
};

export const sleepFor = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(Object.assign(new Error('cancelled'), { cancelled: true }));
    return;
  }
  const timer = setTimeout(() => {
    signal?.removeEventListener('abort', onAbort);
    resolve();
  }, ms);
  const onAbort = () => {
    clearTimeout(timer);
    reject(Object.assign(new Error('cancelled'), { cancelled: true }));
  };
  signal?.addEventListener('abort', onAbort, { once: true });
});

export const bytesToHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export const toBytes = (data) => (typeof data === 'string' ? encode(data) : data);

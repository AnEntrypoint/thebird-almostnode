import { AttributeError, KW, TypeError, ValueError, IndexError, KeyError, LookupError, Tuple, UnicodeDecodeError, UnicodeEncodeError, Dict, bounds, getitem, iter, tup, typeName } from './core.js';
import { ucd } from './unicodedata.js';
import { fmt, repr } from './format.js';

const SURROGATE = /[\ud800-\udfff]/;
const LONE = /\p{Surrogate}/u;
const HIGH = /[^\x00-\x7f]/;

const isText = (x) => typeof x === 'string' || x instanceof String;
const text = (x, what = 'argument') => {
  if (typeof x === 'string') return x;
  if (x instanceof String) return x.valueOf();
  throw new TypeError(`${what} must be str, not ${x === null || x === undefined ? 'None' : typeName(x)}`);
};
const integer = (x, fallback) => {
  if (x === undefined) return fallback;
  if (typeof x === 'number' && Number.isInteger(x)) return x;
  if (typeof x === 'boolean') return Number(x);
  if (typeof x?.__index__ === 'function') return x.__index__();
  throw new TypeError(`'${typeName(x)}' object cannot be interpreted as an integer`);
};
const arrange = (method, args, names) => {
  const named = args.length && args[args.length - 1] instanceof KW ? args.pop().o : null;
  if (args.length > names.length) throw new TypeError(`${method}() takes at most ${names.length} arguments (${args.length} given)`);
  if (named) {
    for (const [key, value] of Object.entries(named)) {
      const at = names.indexOf(key);
      if (at < 0) throw new TypeError(`${method}() got an unexpected keyword argument '${key}'`);
      if (at < args.length && args[at] !== undefined) throw new TypeError(`${method}() got multiple values for argument '${key}'`);
      args[at] = value;
    }
  }
  return args;
};
const plain = (method, args, most) => {
  if (args.length && args[args.length - 1] instanceof KW) throw new TypeError(`${method}() takes no keyword arguments`);
  if (args.length > most) throw new TypeError(`${method}() takes at most ${most} argument${most === 1 ? '' : 's'} (${args.length} given)`);
  return args;
};

export const length = (s) => {
  if (!SURROGATE.test(s)) return s.length;
  let n = 0;
  for (let i = 0; i < s.length; i++, n++) if (s.codePointAt(i) > 0xffff) i++;
  return n;
};
const offset = (s, at) => {
  let i = 0;
  for (let n = 0; n < at; n++) i += s.codePointAt(i) > 0xffff ? 2 : 1;
  return i;
};
const position = (s, units) => length(s.slice(0, units));
const splitsPair = (s, at) => at > 0 && at < s.length && (s.charCodeAt(at) & 0xfc00) === 0xdc00 && (s.charCodeAt(at - 1) & 0xfc00) === 0xd800;
const indexOf = (s, sub, from = 0) => {
  let at = s.indexOf(sub, from);
  while (at >= 0 && (splitsPair(s, at) || splitsPair(s, at + sub.length))) at = at < s.length ? s.indexOf(sub, at + 1) : -1;
  return at;
};
const lastIndexOf = (s, sub, from = s.length) => {
  let at = s.lastIndexOf(sub, from);
  while (at >= 0 && (splitsPair(s, at) || splitsPair(s, at + sub.length))) at = at > 0 ? s.lastIndexOf(sub, at - 1) : -1;
  return at;
};
const startsAt = (s, probe) => s.startsWith(probe) && !splitsPair(s, probe.length);
const endsAt = (s, probe) => s.endsWith(probe) && !splitsPair(s, s.length - probe.length);

export const charAt = (s, i) => {
  const at = integer(i, undefined);
  if (at === undefined) throw new TypeError('string indices must be integers');
  if (!SURROGATE.test(s)) {
    const k = at < 0 ? at + s.length : at;
    if (k < 0 || k >= s.length) throw new IndexError('string index out of range');
    return s[k];
  }
  const points = Array.from(s);
  const k = at < 0 ? at + points.length : at;
  if (k < 0 || k >= points.length) throw new IndexError('string index out of range');
  return points[k];
};

export const slice = (s, start = null, stop = null, step = null) => {
  const items = SURROGATE.test(s) ? Array.from(s) : s;
  const [from, to, by] = bounds(items.length, start, stop, step);
  if (by === 1) {
    const end = Math.max(from, to);
    return typeof items === 'string' ? s.slice(from, end) : items.slice(from, end).join('');
  }
  let out = '';
  if (by > 0) for (let i = from; i < to; i += by) out += items[i];
  else for (let i = from; i > to; i += by) out += items[i];
  return out;
};

export const compareText = (a, b) => {
  const x = a.valueOf();
  const y = b.valueOf();
  if (x === y) return 0;
  const n = Math.min(x.length, y.length);
  let i = 0;
  while (i < n && x.charCodeAt(i) === y.charCodeAt(i)) i++;
  if (i > 0 && (x.charCodeAt(i - 1) & 0xfc00) === 0xd800) i--;
  if (i >= x.length) return -1;
  if (i >= y.length) return 1;
  const p = x.codePointAt(i);
  const q = y.codePointAt(i);
  if (p !== q) return p < q ? -1 : 1;
  return x.length < y.length ? -1 : 1;
};

export const findBytes = (haystack, needle, from = 0) => {
  const last = haystack.length - needle.length;
  if (from > haystack.length) return -1;
  if (!needle.length) return from;
  for (let i = haystack.indexOf(needle[0], from); i >= 0 && i <= last; i = haystack.indexOf(needle[0], i + 1)) {
    let k = 1;
    while (k < needle.length && haystack[i + k] === needle[k]) k++;
    if (k === needle.length) return i;
  }
  return -1;
};

export const digitValue = (d) => {
  const cp = d.codePointAt(0);
  if (!ucd.isDecimal(cp)) return d;
  let start = cp;
  while (start > 0 && ucd.isDecimal(start - 1)) start--;
  return String((cp - start) % 10);
};

const SPACES = new Set();
const spaces = () => {
  if (!SPACES.size) for (let cp = 0; cp <= 0x3000; cp++) if (ucd.isSpace(cp)) SPACES.add(String.fromCharCode(cp));
  return SPACES;
};

const splitSpace = (s, limit) => {
  const space = spaces();
  const out = [];
  let i = 0;
  let left = limit;
  while (left-- !== 0) {
    while (i < s.length && space.has(s[i])) i++;
    if (i === s.length) break;
    const from = i;
    i++;
    while (i < s.length && !space.has(s[i])) i++;
    out.push(s.slice(from, i));
  }
  if (i < s.length) {
    while (i < s.length && space.has(s[i])) i++;
    if (i !== s.length) out.push(s.slice(i));
  }
  return out;
};
const rsplitSpace = (s, limit) => {
  const space = spaces();
  const out = [];
  let i = s.length - 1;
  let left = limit;
  while (left-- !== 0) {
    while (i >= 0 && space.has(s[i])) i--;
    if (i < 0) break;
    const to = i + 1;
    i--;
    while (i >= 0 && !space.has(s[i])) i--;
    out.push(s.slice(i + 1, to));
  }
  if (i >= 0) {
    while (i >= 0 && space.has(s[i])) i--;
    if (i >= 0) out.push(s.slice(0, i + 1));
  }
  return out.reverse();
};

export const split = (s, ...args) => {
  s = text(s);
  const [sep = null, most = -1] = arrange('split', args, ['sep', 'maxsplit']);
  const limit = integer(most, -1);
  if (sep === null) return splitSpace(s, limit);
  const cut = text(sep, 'sep');
  if (!cut.length) throw new ValueError('empty separator');
  const out = [];
  let from = 0;
  for (let n = 0; limit < 0 || n < limit; n++) {
    const at = indexOf(s, cut, from);
    if (at < 0) break;
    out.push(s.slice(from, at));
    from = at + cut.length;
  }
  out.push(s.slice(from));
  return out;
};
export const rsplit = (s, ...args) => {
  s = text(s);
  const [sep = null, most = -1] = arrange('rsplit', args, ['sep', 'maxsplit']);
  const limit = integer(most, -1);
  if (sep === null) return rsplitSpace(s, limit);
  const cut = text(sep, 'sep');
  if (!cut.length) throw new ValueError('empty separator');
  const out = [];
  let to = s.length;
  for (let n = 0; limit < 0 || n < limit; n++) {
    if (to < cut.length) break;
    const at = lastIndexOf(s, cut, to - cut.length);
    if (at < 0) break;
    out.push(s.slice(at + cut.length, to));
    to = at;
  }
  out.push(s.slice(0, to));
  return out.reverse();
};

const BREAKS = /\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/g;
export const splitlines = (s, ...args) => {
  s = text(s);
  const [keep = false] = arrange('splitlines', args, ['keepends']);
  const keepends = Boolean(integer(keep, 0));
  const out = [];
  let from = 0;
  for (const found of s.matchAll(BREAKS)) {
    out.push(s.slice(from, keepends ? found.index + found[0].length : found.index));
    from = found.index + found[0].length;
  }
  if (from < s.length) out.push(s.slice(from));
  return out;
};

const stripper = (method, left, right) => (s, ...args) => {
  s = text(s);
  const [chars = null] = plain(method, args, 1);
  let drop;
  if (chars === null) {
    const space = spaces();
    drop = (c) => space.has(c);
  } else {
    const set = new Set(text(chars, `${method} arg`));
    drop = (c) => set.has(c);
  }
  let from = 0;
  let to = s.length;
  if (left) {
    while (from < to) {
      const c = String.fromCodePoint(s.codePointAt(from));
      if (!drop(c)) break;
      from += c.length;
    }
  }
  if (right) {
    while (to > from) {
      let width = 1;
      if (to - 2 >= from && (s.charCodeAt(to - 1) & 0xfc00) === 0xdc00 && (s.charCodeAt(to - 2) & 0xfc00) === 0xd800) width = 2;
      if (!drop(s.slice(to - width, to))) break;
      to -= width;
    }
  }
  return s.slice(from, to);
};
export const strip = stripper('strip', true, true);
export const lstrip = stripper('lstrip', true, false);
export const rstrip = stripper('rstrip', false, true);

const points = (s) => Array.from(s, (c) => c.codePointAt(0));
const sigma = (cps, i) => {
  let j = i - 1;
  while (j >= 0 && ucd.isCaseIgnorable(cps[j])) j--;
  let final = j >= 0 && ucd.isCased(cps[j]);
  if (final) {
    j = i + 1;
    while (j < cps.length && ucd.isCaseIgnorable(cps[j])) j++;
    final = j === cps.length || !ucd.isCased(cps[j]);
  }
  return final ? '\u03c2' : '\u03c3';
};
const lowerAt = (cps, i) => (cps[i] === 0x3a3 ? sigma(cps, i) : ucd.lowerFull(cps[i]));

export const lower = (s, ...args) => {
  s = text(s);
  plain('lower', args, 0);
  if (!HIGH.test(s)) return s.toLowerCase();
  const cps = points(s);
  let out = '';
  for (let i = 0; i < cps.length; i++) out += lowerAt(cps, i);
  return out;
};
const each = (method, ascii, one) => (s, ...args) => {
  s = text(s);
  plain(method, args, 0);
  if (!HIGH.test(s)) return ascii(s);
  let out = '';
  for (const c of s) out += one(c.codePointAt(0));
  return out;
};
export const upper = each('upper', (s) => s.toUpperCase(), (cp) => ucd.upperFull(cp));
export const casefold = each('casefold', (s) => s.toLowerCase(), (cp) => ucd.foldFull(cp));

export const title = (s, ...args) => {
  s = text(s);
  plain('title', args, 0);
  const cps = points(s);
  let out = '';
  let cased = false;
  for (let i = 0; i < cps.length; i++) {
    out += cased ? lowerAt(cps, i) : ucd.titleFull(cps[i]);
    cased = ucd.isCased(cps[i]);
  }
  return out;
};
export const capitalize = (s, ...args) => {
  s = text(s);
  plain('capitalize', args, 0);
  const cps = points(s);
  let out = '';
  for (let i = 0; i < cps.length; i++) out += i ? lowerAt(cps, i) : ucd.titleFull(cps[i]);
  return out;
};
export const swapcase = (s, ...args) => {
  s = text(s);
  plain('swapcase', args, 0);
  const cps = points(s);
  let out = '';
  for (let i = 0; i < cps.length; i++) {
    if (ucd.isLower(cps[i])) out += ucd.upperFull(cps[i]);
    else if (ucd.isUpper(cps[i])) out += lowerAt(cps, i);
    else out += String.fromCodePoint(cps[i]);
  }
  return out;
};

const adjust = (size, start, end) => {
  let from = start === null || start === undefined ? 0 : integer(start, 0);
  let to = end === null || end === undefined ? size : integer(end, size);
  if (to > size) to = size;
  else if (to < 0) to = Math.max(0, to + size);
  if (from < 0) from = Math.max(0, from + size);
  return [from, to];
};
const locate = (s, sub, start, end, reverse) => {
  const size = length(s);
  const n = length(sub);
  const [from, to] = adjust(size, start, end);
  if (to - from < n) return -1;
  const wide = size !== s.length;
  const head = wide ? offset(s, from) : from;
  const tail = wide ? offset(s, to) : to;
  const part = s.slice(head, tail);
  const at = reverse ? lastIndexOf(part, sub) : indexOf(part, sub);
  if (at < 0) return -1;
  return from + (wide ? position(part, at) : at);
};
const finder = (method, reverse, strict) => (s, ...args) => {
  s = text(s);
  const [sub, start, end] = plain(method, args, 3);
  const at = locate(s, text(sub, `${method}() argument 1`), start, end, reverse);
  if (at < 0 && strict) throw new ValueError('substring not found');
  return at;
};
export const find = finder('find', false, false);
export const rfind = finder('rfind', true, false);
export const index = finder('index', false, true);
export const rindex = finder('rindex', true, true);

export const count = (s, ...args) => {
  s = text(s);
  const [sub, start, end] = plain('count', args, 3);
  const needle = text(sub, 'count() argument 1');
  const size = length(s);
  const [from, to] = adjust(size, start, end);
  if (to - from < 0) return 0;
  if (!needle.length) return to - from + 1;
  if (to - from < length(needle)) return 0;
  const part = from === 0 && to === size ? s : slice(s, from, to);
  let total = 0;
  for (let at = indexOf(part, needle); at >= 0; at = indexOf(part, needle, at + needle.length)) total++;
  return total;
};

const ender = (method, atEnd) => (s, ...args) => {
  s = text(s);
  const [affix, start, end] = plain(method, args, 3);
  if (!(affix instanceof Tuple) && !isText(affix)) throw new TypeError(`${method} first arg must be str or a tuple of str, not ${affix === null ? 'NoneType' : typeName(affix)}`);
  const choices = affix instanceof Tuple ? affix : [affix];
  const whole = (start === undefined || start === null) && (end === undefined || end === null);
  const size = whole ? 0 : length(s);
  const [from, to] = whole ? [0, 0] : adjust(size, start, end);
  for (const choice of choices) {
    if (!isText(choice)) throw new TypeError(`tuple for ${method} must only contain str, not ${choice === null ? 'NoneType' : typeName(choice)}`);
    const probe = choice.valueOf();
    if (whole) {
      if (atEnd ? endsAt(s, probe) : startsAt(s, probe)) return true;
      continue;
    }
    if (to - length(probe) < from) continue;
    const part = slice(s, from, to);
    if (atEnd ? endsAt(part, probe) : startsAt(part, probe)) return true;
  }
  return false;
};
export const startswith = ender('startswith', false);
export const endswith = ender('endswith', true);

export const replace = (s, ...args) => {
  s = text(s);
  const named = args.length && args[args.length - 1] instanceof KW ? args.pop().o : null;
  if (named) {
    const keys = Object.keys(named);
    if (keys.length !== 1 || keys[0] !== 'count' || args.length > 2) throw new TypeError('replace() takes at most 3 arguments');
    args[2] = named.count;
  }
  const [old, fresh, most = -1] = args;
  const from = text(old, 'replace() argument 1');
  const to = text(fresh, 'replace() argument 2');
  let limit = integer(most, -1);
  if (limit < 0) limit = Infinity;
  if (limit === 0) return s;
  if (!from.length) {
    let out = '';
    let used = 0;
    for (const c of s) {
      if (used < limit) {
        out += to;
        used++;
      }
      out += c;
    }
    return used < limit ? out + to : out;
  }
  let out = '';
  let at = 0;
  for (let n = 0; n < limit; n++) {
    const found = indexOf(s, from, at);
    if (found < 0) break;
    out += s.slice(at, found) + to;
    at = found + from.length;
  }
  return out + s.slice(at);
};

export const join = (s, ...args) => {
  s = text(s);
  const [items] = plain('join', args, 1);
  if (items === null || items === undefined) throw new TypeError('can only join an iterable');
  const parts = [];
  for (const item of iter(items)) {
    if (!isText(item)) throw new TypeError(`sequence item ${parts.length}: expected str instance, ${item === null ? 'NoneType' : typeName(item)} found`);
    parts.push(item.valueOf());
  }
  return parts.join(s);
};

const NUMERIC_ATTRIBUTES = { real: (n) => n, numerator: (n) => n, imag: () => 0, denominator: () => 1 };
const member = (value, key) => {
  if ((typeof value === 'number' || typeof value === 'boolean') && Object.hasOwn(NUMERIC_ATTRIBUTES, key)) return NUMERIC_ATTRIBUTES[key](Number(value));
  let found = value === null || value === undefined || typeof value !== 'object' && typeof value !== 'function' ? undefined : value[key];
  if (found === undefined && typeof value?.__getattr__ === 'function') found = value.__getattr__(key);
  if (found === undefined) throw new AttributeError(`'${value === null || value === undefined ? 'NoneType' : typeName(value)}' object has no attribute '${key}'`);
  return found;
};
const closing = (template, from) => {
  let depth = 1;
  let bracket = false;
  for (let i = from; i < template.length; i++) {
    const c = template[i];
    if (bracket) {
      if (c === ']') bracket = false;
    } else if (c === '[' && depth === 1) bracket = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  throw new ValueError("expected '}' before end of string");
};
const split_field = (field) => {
  let i = 0;
  let bracket = false;
  for (; i < field.length; i++) {
    const c = field[i];
    if (bracket) {
      if (c === ']') bracket = false;
    } else if (c === '[') bracket = true;
    else if (c === '{') throw new ValueError("unexpected '{' in field name");
    else if (c === ':' || c === '!') break;
  }
  const name = field.slice(0, i);
  let conversion = null;
  let spec = '';
  if (field[i] === '!') {
    const cp = field.codePointAt(i + 1);
    if (cp === undefined) throw new ValueError('end of string while looking for conversion specifier');
    conversion = String.fromCodePoint(cp);
    i += 1 + conversion.length;
    if (i < field.length && field[i] !== ':') throw new ValueError("expected ':' after conversion specifier");
  }
  if (field[i] === ':') spec = field.slice(i + 1);
  return [name, conversion, spec];
};
const digits = (s) => {
  if (!s) return null;
  let out = 0;
  for (const c of s) {
    const cp = c.codePointAt(0);
    if (!ucd.isDecimal(cp)) return null;
    out = out * 10 + Number(digitValue(c));
  }
  return out;
};
const render = (template, state, depth) => {
  if (depth < 0) throw new ValueError('Max string recursion exceeded');
  let out = '';
  for (let i = 0; i < template.length; ) {
    const c = template[i];
    if (c !== '{' && c !== '}') {
      out += c;
      i++;
      continue;
    }
    if (template[i + 1] === c) {
      out += c;
      i += 2;
      continue;
    }
    if (c === '}') throw new ValueError("Single '}' encountered in format string");
    if (i + 1 >= template.length) throw new ValueError("Single '{' encountered in format string");
    const end = closing(template, i + 1);
    const [name, conversion, spec] = split_field(template.slice(i + 1, end));
    const head = /^[^.[]*/.exec(name)[0];
    let key = digits(head);
    if (head === '') {
      if (state.manual) throw new ValueError('cannot switch from manual field specification to automatic field numbering');
      state.automatic = true;
      key = state.next++;
    } else if (key !== null) {
      if (state.automatic) throw new ValueError('cannot switch from automatic field numbering to manual field specification');
      state.manual = true;
    }
    let value = key === null ? state.keyword(head) : state.positional(key);
    for (let rest = name.slice(head.length); rest; ) {
      if (rest[0] === '.') {
        const attr = /^\.([^.[]*)/.exec(rest)[1];
        if (!attr) throw new ValueError('Empty attribute in format string');
        value = member(value, attr);
        rest = rest.slice(attr.length + 1);
      } else if (rest[0] === '[') {
        const close = rest.indexOf(']');
        if (close < 0) throw new ValueError("Missing ']' in format string");
        const item = rest.slice(1, close);
        if (!item) throw new ValueError('Empty attribute in format string');
        const number = digits(item);
        if (number === null && Array.isArray(value)) throw new TypeError(`${value instanceof Tuple ? 'tuple' : 'list'} indices must be integers or slices, not str`);
        value = getitem(value, number === null ? item : number);
        rest = rest.slice(close + 1);
      } else throw new ValueError("Only '.' or '[' may follow ']' in format field specifier");
    }
    if (conversion !== null && !'rsa'.includes(conversion)) throw new ValueError(`Unknown conversion specifier ${conversion}`);
    const inner = spec.includes('{') ? render(spec, state, depth - 1) : spec;
    out += fmt(value, inner, conversion ?? undefined);
    i = end + 1;
  }
  return out;
};
export const format = (s, ...args) => {
  s = text(s);
  const named = args.length && args[args.length - 1] instanceof KW ? args.pop().o : {};
  return render(
    s,
    {
      next: 0,
      manual: false,
      automatic: false,
      positional: (i) => {
        if (i >= args.length) throw new IndexError(`Replacement index ${i} out of range for positional args tuple`);
        return args[i];
      },
      keyword: (key) => {
        if (!Object.hasOwn(named, key)) throw new KeyError(key);
        return named[key];
      },
    },
    1,
  );
};
export const format_map = (s, ...args) => {
  s = text(s);
  const [mapping] = plain('format_map', args, 1);
  return render(
    s,
    {
      next: 0,
      manual: false,
      automatic: false,
      positional: () => {
        throw new ValueError('Format string contains positional fields');
      },
      keyword: (key) => getitem(mapping, key),
    },
    1,
  );
};

export const partition = (s, ...args) => {
  s = text(s);
  const [sep] = plain('partition', args, 1);
  const cut = text(sep);
  if (!cut.length) throw new ValueError('empty separator');
  const at = indexOf(s, cut);
  return at < 0 ? tup(s, '', '') : tup(s.slice(0, at), cut, s.slice(at + cut.length));
};
export const rpartition = (s, ...args) => {
  s = text(s);
  const [sep] = plain('rpartition', args, 1);
  const cut = text(sep);
  if (!cut.length) throw new ValueError('empty separator');
  const at = lastIndexOf(s, cut);
  return at < 0 ? tup('', '', s) : tup(s.slice(0, at), cut, s.slice(at + cut.length));
};
export const removeprefix = (s, ...args) => {
  s = text(s);
  const [affix] = plain('removeprefix', args, 1);
  const cut = text(affix, 'removeprefix() argument');
  return cut && startsAt(s, cut) ? s.slice(cut.length) : s;
};
export const removesuffix = (s, ...args) => {
  s = text(s);
  const [affix] = plain('removesuffix', args, 1);
  const cut = text(affix, 'removesuffix() argument');
  return cut && endsAt(s, cut) ? s.slice(0, -cut.length) : s;
};

const every = (method, test, empty) => (s, ...args) => {
  s = text(s);
  plain(method, args, 0);
  if (!s.length) return empty;
  for (const c of s) if (!test(c.codePointAt(0))) return false;
  return true;
};
export const isalnum = every('isalnum', (cp) => ucd.isAlnum(cp), false);
export const isalpha = every('isalpha', (cp) => ucd.isAlpha(cp), false);
export const isdigit = every('isdigit', (cp) => ucd.isDigit(cp), false);
export const isdecimal = every('isdecimal', (cp) => ucd.isDecimal(cp), false);
export const isnumeric = every('isnumeric', (cp) => ucd.isNumeric(cp), false);
export const isspace = every('isspace', (cp) => ucd.isSpace(cp), false);
export const isprintable = every('isprintable', (cp) => ucd.isPrintable(cp), true);
export const isascii = every('isascii', (cp) => cp < 128, true);

export const isupper = (s, ...args) => {
  s = text(s);
  plain('isupper', args, 0);
  let cased = false;
  for (const c of s) {
    const cp = c.codePointAt(0);
    if (ucd.isLower(cp) || ucd.isTitle(cp)) return false;
    if (!cased && ucd.isUpper(cp)) cased = true;
  }
  return cased;
};
export const islower = (s, ...args) => {
  s = text(s);
  plain('islower', args, 0);
  let cased = false;
  for (const c of s) {
    const cp = c.codePointAt(0);
    if (ucd.isUpper(cp) || ucd.isTitle(cp)) return false;
    if (!cased && ucd.isLower(cp)) cased = true;
  }
  return cased;
};
export const istitle = (s, ...args) => {
  s = text(s);
  plain('istitle', args, 0);
  let cased = false;
  let previous = false;
  for (const c of s) {
    const cp = c.codePointAt(0);
    if (ucd.isUpper(cp) || ucd.isTitle(cp)) {
      if (previous) return false;
      previous = cased = true;
    } else if (ucd.isLower(cp)) {
      if (!previous) return false;
      previous = cased = true;
    } else previous = false;
  }
  return cased;
};
export const isidentifier = (s, ...args) => {
  s = text(s);
  plain('isidentifier', args, 0);
  let first = true;
  for (const c of s) {
    const cp = c.codePointAt(0);
    if (first ? !(cp === 95 || ucd.isXidStart(cp)) : !ucd.isXidContinue(cp)) return false;
    first = false;
  }
  return !first;
};

export const translate = (s, ...args) => {
  s = text(s);
  const [table] = plain('translate', args, 1);
  const lookup = table instanceof Dict && !table.__missing__ ? (cp) => (table.has(cp) ? table.getitem(cp) : undefined) : null;
  let out = '';
  for (const c of s) {
    const cp = c.codePointAt(0);
    let to;
    if (lookup) to = lookup(cp);
    else {
      try {
        to = getitem(table, cp);
      } catch (error) {
        if (!(error instanceof LookupError)) throw error;
        to = undefined;
      }
    }
    if (to === undefined) out += c;
    else if (to === null) continue;
    else if (typeof to === 'number') {
      if (to < 0 || to > 0x10ffff) throw new ValueError('character mapping must be in range(0x110000)');
      out += String.fromCodePoint(to);
    } else if (isText(to)) out += to.valueOf();
    else throw new TypeError('character mapping must return integer, None or str');
  }
  return out;
};
export const maketrans = (...args) => {
  const [x, y, z] = plain('maketrans', args, 3);
  const out = new Dict();
  if (y !== undefined) {
    const from = points(text(x, 'maketrans() argument 1'));
    const to = points(text(y, 'maketrans() argument 2'));
    if (from.length !== to.length) throw new ValueError('the first two maketrans arguments must have equal length');
    for (let i = 0; i < from.length; i++) out.set(from[i], to[i]);
    if (z !== undefined) for (const cp of points(text(z, 'maketrans() argument 3'))) out.set(cp, null);
    return out;
  }
  if (!(x instanceof Dict)) throw new TypeError('if you give only one argument to maketrans it must be a dict');
  for (const [key, value] of x.items()) {
    if (isText(key)) {
      const cps = points(key.valueOf());
      if (cps.length !== 1) throw new ValueError('string keys in translate table must be of length 1');
      out.set(cps[0], value);
    } else if (typeof key === 'number') out.set(key, value);
    else throw new TypeError('keys in translate table must be strings or integers');
  }
  return out;
};

const CODECS = {
  utf_8: 'utf-8', utf8: 'utf-8', u8: 'utf-8', utf: 'utf-8', cp65001: 'utf-8',
  utf_8_sig: 'utf-8-sig',
  ascii: 'ascii', us_ascii: 'ascii', 646: 'ascii',
  latin_1: 'latin-1', latin1: 'latin-1', latin: 'latin-1', iso_8859_1: 'latin-1', iso8859_1: 'latin-1', iso8859: 'latin-1', '8859': 'latin-1', cp819: 'latin-1', l1: 'latin-1',
  utf_16: 'utf-16', utf16: 'utf-16', u16: 'utf-16',
  utf_16_le: 'utf-16-le', utf_16le: 'utf-16-le', utf_16_be: 'utf-16-be', utf_16be: 'utf-16-be',
};
const codec = (name) => {
  const found = CODECS[text(name, 'encoding').toLowerCase().replace(/[^a-z0-9.]+/g, '_')];
  if (!found) throw new LookupError(`unknown encoding: ${name}`);
  return found;
};
const HANDLERS = ['strict', 'ignore', 'replace', 'backslashreplace', 'xmlcharrefreplace', 'surrogateescape', 'surrogatepass'];
const handler = (errors) => {
  const name = errors === undefined || errors === null ? 'strict' : text(errors, 'errors');
  if (!HANDLERS.includes(name)) throw new LookupError(`unknown error handler name '${name}'`);
  return name;
};
const hex = (n, width) => n.toString(16).padStart(width, '0');
const escapePoint = (cp) => (cp < 0x100 ? `\\x${hex(cp, 2)}` : cp < 0x10000 ? `\\u${hex(cp, 4)}` : `\\U${hex(cp, 8)}`);
const failure = (Kind, encoding, object, start, end, reason, message) => {
  const error = new Kind(encoding, object, start, end, reason);
  Object.assign(error, { encoding, object, start, end, reason });
  error.__str__ = () => message;
  return error;
};

const utf8 = new TextEncoder();
export const encode = (s, ...args) => {
  s = text(s);
  const [encoding = 'utf-8', errors] = arrange('encode', args, ['encoding', 'errors']);
  const kind = codec(encoding);
  const mode = handler(errors);
  if ((kind === 'utf-8' || kind === 'utf-8-sig') && !LONE.test(s)) {
    const out = utf8.encode(s);
    if (kind === 'utf-8') return out;
    const marked = new Uint8Array(out.length + 3);
    marked.set([0xef, 0xbb, 0xbf]);
    marked.set(out, 3);
    return marked;
  }
  const limit = kind === 'ascii' ? 128 : kind === 'latin-1' ? 256 : 0x110000;
  const wide = kind.startsWith('utf-16');
  const big = kind === 'utf-16-be';
  const out = kind === 'utf-16' ? [0xff, 0xfe] : kind === 'utf-8-sig' ? [0xef, 0xbb, 0xbf] : [];
  const put = (cp) => {
    if (wide) {
      const units = cp > 0xffff ? [0xd800 + ((cp - 0x10000) >> 10), 0xdc00 + ((cp - 0x10000) & 0x3ff)] : [cp];
      for (const u of units) out.push(...(big ? [u >> 8, u & 255] : [u & 255, u >> 8]));
    } else if (limit <= 256 || cp < 128) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  };
  let at = 0;
  for (const c of s) {
    const cp = c.codePointAt(0);
    const surrogate = cp >= 0xd800 && cp <= 0xdfff;
    if (cp < limit && !(surrogate && limit > 256)) put(cp);
    else if (mode === 'ignore') {
    } else if (mode === 'replace') put(63);
    else if (mode === 'backslashreplace') for (const e of escapePoint(cp)) put(e.charCodeAt(0));
    else if (mode === 'xmlcharrefreplace') for (const e of `&#${cp};`) put(e.charCodeAt(0));
    else if (mode === 'surrogateescape' && cp >= 0xdc80 && cp <= 0xdcff && !wide) out.push(cp - 0xdc00);
    else if (mode === 'surrogatepass' && surrogate && limit > 256) put(cp);
    else {
      const reason = limit <= 256 ? `ordinal not in range(${limit})` : 'surrogates not allowed';
      const shown = kind === 'utf-8-sig' ? 'utf-8' : kind;
      throw failure(UnicodeEncodeError, shown, s, at, at + 1, reason, `'${shown}' codec can't encode character '${escapePoint(cp)}' in position ${at}: ${reason}`);
    }
    at++;
  }
  return Uint8Array.from(out);
};

const strictDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export const decode = (data, ...args) => {
  if (!(data instanceof Uint8Array)) throw new TypeError(`decoding to str: need a bytes-like object, ${data === null ? 'NoneType' : typeName(data)} found`);
  const [encoding = 'utf-8', errors] = arrange('decode', args, ['encoding', 'errors']);
  let kind = codec(encoding);
  const mode = handler(errors);
  let from = 0;
  if (kind === 'utf-8-sig') {
    if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) from = 3;
    kind = 'utf-8';
  }
  if (kind === 'utf-8') {
    try {
      return strictDecoder.decode(from ? data.subarray(from) : data);
    } catch (error) {
      if (!(error instanceof globalThis.TypeError)) throw error;
    }
  }
  const units = [];
  let out = '';
  const emit = (cp) => {
    units.push(cp);
    if (units.length >= 4096) {
      out += String.fromCodePoint(...units);
      units.length = 0;
    }
  };
  const bad = (start, end, reason) => {
    if (mode === 'ignore') return;
    if (mode === 'replace') emit(0xfffd);
    else if (mode === 'backslashreplace') for (let i = start; i < end; i++) for (const e of `\\x${hex(data[i], 2)}`) emit(e.charCodeAt(0));
    else if (mode === 'surrogateescape' && data.subarray(start, end).every((b) => b >= 128)) for (let i = start; i < end; i++) emit(0xdc00 + data[i]);
    else {
      const where = end - start === 1 ? `byte 0x${hex(data[start], 2)} in position ${start}` : `bytes in position ${start}-${end - 1}`;
      throw failure(UnicodeDecodeError, kind, data, start, end, reason, `'${kind}' codec can't decode ${where}: ${reason}`);
    }
  };
  const n = data.length;
  if (kind === 'ascii' || kind === 'latin-1') {
    for (let i = 0; i < n; i++) {
      if (kind === 'ascii' && data[i] > 127) bad(i, i + 1, 'ordinal not in range(128)');
      else emit(data[i]);
    }
  } else if (kind.startsWith('utf-16')) {
    let big = kind === 'utf-16-be';
    let i = 0;
    if (kind === 'utf-16' && n >= 2 && ((data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff))) {
      big = data[0] === 0xfe;
      i = 2;
    }
    const unit = (k) => (big ? (data[k] << 8) | data[k + 1] : data[k] | (data[k + 1] << 8));
    while (i < n) {
      if (i + 1 >= n) {
        bad(i, n, 'truncated data');
        break;
      }
      const u = unit(i);
      if (u < 0xd800 || u > 0xdfff) {
        emit(u);
        i += 2;
      } else if (u > 0xdbff) {
        bad(i, i + 2, 'illegal encoding');
        i += 2;
      } else if (i + 3 >= n) {
        bad(i, n, 'unexpected end of data');
        break;
      } else {
        const v = unit(i + 2);
        if (v >= 0xdc00 && v <= 0xdfff) {
          emit(0x10000 + ((u - 0xd800) << 10) + (v - 0xdc00));
          i += 4;
        } else {
          bad(i, i + 2, 'illegal UTF-16 surrogate');
          i += 2;
        }
      }
    }
  } else {
    for (let i = from; i < n; ) {
      const b = data[i];
      if (b < 0x80) {
        emit(b);
        i++;
        continue;
      }
      const need = b >= 0xc2 && b <= 0xdf ? 1 : b >= 0xe0 && b <= 0xef ? 2 : b >= 0xf0 && b <= 0xf4 ? 3 : 0;
      if (!need) {
        bad(i, i + 1, 'invalid start byte');
        i++;
        continue;
      }
      if (mode === 'surrogatepass' && b === 0xed && data[i + 1] >= 0xa0 && data[i + 1] <= 0xbf && (data[i + 2] & 0xc0) === 0x80) {
        emit(0xd000 | ((data[i + 1] & 63) << 6) | (data[i + 2] & 63));
        i += 3;
        continue;
      }
      let cp = b & (0x3f >> need);
      let k = 1;
      for (; k <= need; k++) {
        const c = data[i + k];
        const low = k === 1 && b === 0xe0 ? 0xa0 : k === 1 && b === 0xf0 ? 0x90 : 0x80;
        const high = k === 1 && b === 0xed ? 0x9f : k === 1 && b === 0xf4 ? 0x8f : 0xbf;
        if (c === undefined || c < low || c > high) break;
        cp = (cp << 6) | (c & 63);
      }
      if (k <= need) {
        bad(i, i + k, i + k >= n ? 'unexpected end of data' : 'invalid continuation byte');
        i += k;
        continue;
      }
      emit(cp);
      i += need + 1;
    }
  }
  return units.length ? out + String.fromCodePoint(...units) : out;
};

const width = (value) => {
  if (value === undefined) throw new TypeError('missing required argument: width');
  return integer(value, 0);
};
export const zfill = (s, ...args) => {
  s = text(s);
  const [size] = plain('zfill', args, 1);
  const pad = width(size) - length(s);
  if (pad <= 0) return s;
  const sign = s[0] === '+' || s[0] === '-' ? s[0] : '';
  return sign + '0'.repeat(pad) + s.slice(sign.length);
};
const filler = (value) => {
  if (value === undefined) return ' ';
  if (!isText(value)) throw new TypeError('The fill character must be a unicode character, not ' + (value === null ? 'NoneType' : typeName(value)));
  if (length(value.valueOf()) !== 1) throw new TypeError('The fill character must be exactly one character long');
  return value.valueOf();
};
const justify = (method, share) => (s, ...args) => {
  s = text(s);
  const [size, fill] = plain(method, args, 2);
  const target = width(size);
  const c = filler(fill);
  const pad = target - length(s);
  if (pad <= 0) return s;
  const left = share(pad, target);
  return c.repeat(left) + s + c.repeat(pad - left);
};
export const ljust = justify('ljust', () => 0);
export const rjust = justify('rjust', (pad) => pad);
export const center = justify('center', (pad, target) => Math.floor(pad / 2) + (pad & target & 1));

export const expandtabs = (s, ...args) => {
  s = text(s);
  const [size = 8] = arrange('expandtabs', args, ['tabsize']);
  const tab = integer(size, 8);
  let out = '';
  let column = 0;
  for (const c of s) {
    if (c === '\t') {
      if (tab > 0) {
        const pad = tab - (column % tab);
        out += ' '.repeat(pad);
        column += pad;
      }
    } else {
      out += c;
      column = c === '\n' || c === '\r' ? 0 : column + 1;
    }
  }
  return out;
};

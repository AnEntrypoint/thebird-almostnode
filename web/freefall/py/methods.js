import { AttributeError, ByteArray, TypeError, ValueError, IndexError, KW, Tuple, tup, bounds, compare, eq, iter, t, typeName } from './core.js';
import * as S from './str.js';
import { repr } from './format.js';
import { intToBytes } from './ints.js';

const none = (x) => x === null || x === undefined;
const missing = (obj, name) => new AttributeError(`'${none(obj) ? 'NoneType' : typeName(obj)}' object has no attribute '${name}'`);
const forward = (name, obj, args) => {
  if (none(obj)) throw missing(obj, name);
  let method = obj[name];
  if (method === undefined && typeof obj.__getattr__ === 'function') method = obj.__getattr__(name);
  if (typeof method !== 'function') {
    if (method === undefined) throw missing(obj, name);
    throw new TypeError(`'${typeName(method)}' object is not callable`);
  }
  return method.apply(obj, args);
};

const noKeywords = (name, args, least, most) => {
  if (args.length && args[args.length - 1] instanceof KW) throw new TypeError(`${name}() takes no keyword arguments`);
  if (args.length < least || args.length > most) throw new TypeError(`${name}() takes ${least === most ? 'exactly' : args.length < least ? 'at least' : 'at most'} ${args.length < least ? least : most} argument${(args.length < least ? least : most) === 1 ? '' : 's'} (${args.length} given)`);
  return args;
};
const integer = (x) => {
  if (typeof x === 'number' && Number.isInteger(x)) return x;
  if (typeof x === 'boolean') return Number(x);
  if (typeof x?.__index__ === 'function') return x.__index__();
  throw new TypeError(`'${typeName(x)}' object cannot be interpreted as an integer`);
};
const same = (a, b) => Object.is(a, b) || eq(a, b);
const search = (items, value, args) => {
  const [start = 0, stop = items.length] = args;
  const [from, to] = bounds(items.length, start, stop, 1);
  for (let i = from; i < to && i < items.length; i++) if (same(items[i], value)) return i;
  return -1;
};

const sequence = {
  index(items, ...args) {
    const [value, ...rest] = noKeywords('index', args, 1, 3);
    const at = search(items, value, rest.map(integer));
    if (at < 0) throw new ValueError(items instanceof Tuple ? 'tuple.index(x): x not in tuple' : `${repr(value)} is not in list`);
    return at;
  },
  count(items, ...args) {
    const [value] = noKeywords('count', args, 1, 1);
    let total = 0;
    for (const item of items) if (same(item, value)) total++;
    return total;
  },
};
const mutable = {
  append(items, ...args) {
    const [value] = noKeywords('append', args, 1, 1);
    items.push(value);
    return null;
  },
  extend(items, ...args) {
    const [other] = noKeywords('extend', args, 1, 1);
    for (const item of other === items ? items.slice() : iter(other)) items.push(item);
    return null;
  },
  insert(items, ...args) {
    const [index, value] = noKeywords('insert', args, 2, 2);
    let at = integer(index);
    if (at < 0) at = Math.max(0, at + items.length);
    items.splice(Math.min(at, items.length), 0, value);
    return null;
  },
  pop(items, ...args) {
    const [index = -1] = noKeywords('pop', args, 0, 1);
    let at = integer(index);
    if (!items.length) throw new IndexError('pop from empty list');
    if (at < 0) at += items.length;
    if (at < 0 || at >= items.length) throw new IndexError('pop index out of range');
    return at === items.length - 1 ? items.pop() : items.splice(at, 1)[0];
  },
  remove(items, ...args) {
    const [value] = noKeywords('remove', args, 1, 1);
    const at = search(items, value, []);
    if (at < 0) throw new ValueError('list.remove(x): x not in list');
    items.splice(at, 1);
    return null;
  },
  sort(items, ...args) {
    const named = args.length && args[args.length - 1] instanceof KW ? args.pop().o : {};
    if (args.length) throw new TypeError('sort() takes no positional arguments');
    for (const key of Object.keys(named)) if (key !== 'key' && key !== 'reverse') throw new TypeError(`sort() got an unexpected keyword argument '${key}'`);
    const { key = null, reverse = false } = named;
    const sign = t(reverse) ? -1 : 1;
    const pairs = Array.from(items, (item) => ({ item, by: key === null ? item : key(item) }));
    pairs.sort((a, b) => sign * compare(a.by, b.by));
    for (let i = 0; i < pairs.length; i++) items[i] = pairs[i].item;
    return null;
  },
  reverse(items, ...args) {
    noKeywords('reverse', args, 0, 0);
    items.reverse();
    return null;
  },
  clear(items, ...args) {
    noKeywords('clear', args, 0, 0);
    items.length = 0;
    return null;
  },
  copy(items, ...args) {
    noKeywords('copy', args, 0, 0);
    return Array.prototype.slice.call(items);
  },
};

const CHUNK = 8192;
const text = (data) => {
  let out = '';
  for (let i = 0; i < data.length; i += CHUNK) out += String.fromCharCode.apply(null, data.subarray(i, i + CHUNK));
  return out;
};
const data = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const like = (x) => {
  if (x instanceof Uint8Array) return text(x);
  throw new TypeError(`a bytes-like object is required, not '${none(x) ? 'NoneType' : typeName(x)}'`);
};
const wrapped = (value) => (typeof value === 'string' ? data(value) : Array.isArray(value) ? (value instanceof Tuple ? tup(...value.map(data)) : value.map(data)) : value);
const sub = (x) => (typeof x === 'number' ? String.fromCharCode(byte(x)) : like(x));
const byte = (x) => {
  if (x < 0 || x > 255) throw new ValueError('byte must be in range(0, 256)');
  return x;
};
const BLANK = ' \t\n\r\x0b\x0c';
const blank = (c) => BLANK.includes(c);
const splitBlank = (s, limit, reverse) => {
  const chars = reverse ? [...s].reverse().join('') : s;
  const out = [];
  let i = 0;
  let left = limit;
  while (left-- !== 0) {
    while (i < chars.length && blank(chars[i])) i++;
    if (i === chars.length) break;
    const from = i;
    while (i < chars.length && !blank(chars[i])) i++;
    out.push(chars.slice(from, i));
  }
  while (i < chars.length && blank(chars[i])) i++;
  if (i < chars.length) out.push(chars.slice(i));
  return reverse ? out.map((part) => [...part].reverse().join('')).reverse() : out;
};
const splitter = (name, reverse) => (value, ...args) => {
  const named = args.length && args[args.length - 1] instanceof KW ? args.pop().o : {};
  const sep = args.length ? args[0] : (named.sep ?? null);
  const limit = integer(args.length > 1 ? args[1] : (named.maxsplit ?? -1));
  const s = text(value);
  return wrapped(sep === null ? splitBlank(s, limit, reverse) : S[name](s, like(sep), limit));
};
const shift = (from, to, offset) => (s) => s.replace(new RegExp(`[${from}-${to}]`, 'g'), (c) => String.fromCharCode(c.charCodeAt(0) + offset));
const lowerAscii = shift('A', 'Z', 32);
const upperAscii = shift('a', 'z', -32);
const titleAscii = (s) => s.replace(/[A-Za-z]+/g, (w) => upperAscii(w[0]) + lowerAscii(w.slice(1)));
const predicate = (test) => (value, ...args) => {
  noKeywords('isX', args, 0, 0);
  return test(text(value));
};
const locator = (name) => (value, ...args) => {
  const [needle, start, end] = noKeywords(name, args, 1, 3);
  const s = text(value);
  try {
    return S[name](s, sub(needle), start, end);
  } catch (error) {
    if (error instanceof ValueError && error.args[0] === 'substring not found') throw new ValueError('subsection not found');
    throw error;
  }
};
const edge = (name) => (value, ...args) => {
  const [affix, start, end] = noKeywords(name, args, 1, 3);
  const probe = affix instanceof Tuple ? tup(...affix.map(like)) : like(affix);
  return S[name](text(value), probe, start, end);
};
const stripBytes = (name) => (value, ...args) => {
  const [chars = null] = noKeywords(name, args, 0, 1);
  return data(S[name](text(value), chars === null ? BLANK : like(chars)));
};
const padded = (name) => (value, ...args) => {
  const [width, fill] = noKeywords(name, args, 1, 2);
  return data(S[name](text(value), width, ...(fill === undefined ? [] : [like(fill)])));
};
const mapped = (change) => (value, ...args) => {
  noKeywords('bytes method', args, 0, 0);
  return data(change(text(value)));
};

const binary = {
  decode: (value, ...args) => S.decode(value, ...args),
  hex(value, ...args) {
    const [sep, per = 1] = noKeywords('hex', args, 0, 2);
    const pairs = Array.from(value, (b) => b.toString(16).padStart(2, '0'));
    if (sep === undefined || !per || !pairs.length) return pairs.join('');
    const mark = typeof sep === 'string' ? sep : text(sep);
    if (mark.length !== 1) throw new ValueError('sep must be length 1.');
    const size = Math.abs(per);
    let out = '';
    for (let i = 0; i < pairs.length; i++) {
      const boundary = per > 0 ? (pairs.length - i) % size === 0 : i % size === 0;
      if (i && boundary) out += mark;
      out += pairs[i];
    }
    return out;
  },
  split: splitter('split', false),
  rsplit: splitter('rsplit', true),
  splitlines(value, ...args) {
    const named = args.length && args[args.length - 1] instanceof KW ? args.pop().o : {};
    const keep = t(args.length ? args[0] : (named.keepends ?? false));
    const found = text(value).match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+/g) ?? [];
    return found.map((line) => data(keep ? line : line.replace(/\r\n$|[\r\n]$/, '')));
  },
  strip: stripBytes('strip'),
  lstrip: stripBytes('lstrip'),
  rstrip: stripBytes('rstrip'),
  startswith: edge('startswith'),
  endswith: edge('endswith'),
  find: locator('find'),
  rfind: locator('rfind'),
  index: locator('index'),
  rindex: locator('rindex'),
  count: locator('count'),
  replace(value, ...args) {
    const [old, fresh, most = -1] = noKeywords('replace', args, 2, 3);
    return data(S.replace(text(value), like(old), like(fresh), most));
  },
  join(value, ...args) {
    const [items] = noKeywords('join', args, 1, 1);
    const parts = [];
    for (const item of iter(items)) parts.push(like(item));
    return data(parts.join(text(value)));
  },
  partition(value, ...args) {
    const [sep] = noKeywords('partition', args, 1, 1);
    return wrapped(S.partition(text(value), like(sep)));
  },
  rpartition(value, ...args) {
    const [sep] = noKeywords('rpartition', args, 1, 1);
    return wrapped(S.rpartition(text(value), like(sep)));
  },
  removeprefix(value, ...args) {
    const [affix] = noKeywords('removeprefix', args, 1, 1);
    return data(S.removeprefix(text(value), like(affix)));
  },
  removesuffix(value, ...args) {
    const [affix] = noKeywords('removesuffix', args, 1, 1);
    return data(S.removesuffix(text(value), like(affix)));
  },
  lower: mapped(lowerAscii),
  upper: mapped(upperAscii),
  swapcase: mapped((s) => s.replace(/[A-Za-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) ^ 32))),
  title: mapped(titleAscii),
  capitalize: mapped((s) => upperAscii(s.slice(0, 1)) + lowerAscii(s.slice(1))),
  isalnum: predicate((s) => /^[0-9A-Za-z]+$/.test(s)),
  isalpha: predicate((s) => /^[A-Za-z]+$/.test(s)),
  isdigit: predicate((s) => /^[0-9]+$/.test(s)),
  isspace: predicate((s) => /^[ \t\n\r\x0b\x0c]+$/.test(s)),
  isupper: predicate((s) => /[A-Z]/.test(s) && !/[a-z]/.test(s)),
  islower: predicate((s) => /[a-z]/.test(s) && !/[A-Z]/.test(s)),
  istitle: predicate((s) => /[A-Za-z]/.test(s) && s === titleAscii(s)),
  isascii: predicate((s) => /^[\x00-\x7f]*$/.test(s)),
  zfill: padded('zfill'),
  ljust: padded('ljust'),
  rjust: padded('rjust'),
  center: padded('center'),
  expandtabs: (value, ...args) => data(S.expandtabs(text(value), ...args)),
  translate(value, ...args) {
    const named = args.length && args[args.length - 1] instanceof KW ? args.pop().o : {};
    const [table, removed = named.delete] = args;
    const drop = removed === undefined ? '' : like(removed);
    if (table !== null && like(table).length !== 256) throw new ValueError('translation table must be 256 characters long');
    return Uint8Array.from(value.filter((b) => !drop.includes(String.fromCharCode(b))), (b) => (table === null ? b : table[b]));
  },
  copy: (value) => value.slice(),
  reverse(value) {
    value.reverse();
    return null;
  },
};

const isText = (x) => typeof x === 'string' || x instanceof String;
const dispatch = (name) => {
  const onString = Object.hasOwn(S, name) ? S[name] : null;
  const onList = Object.hasOwn(mutable, name) ? mutable[name] : null;
  const onSequence = Object.hasOwn(sequence, name) ? sequence[name] : null;
  const onBytes = Object.hasOwn(binary, name) ? binary[name] : null;
  return (obj, ...args) => {
    if (isText(obj)) {
      if (typeof obj !== 'string' && obj[name] !== String.prototype[name]) return forward(name, obj, args);
      if (!onString) throw missing('', name);
      return onString(obj.valueOf(), ...args);
    }
    if (Array.isArray(obj)) {
      if (obj[name] !== Array.prototype[name] && obj[name] !== undefined) return forward(name, obj, args);
      const found = onSequence ?? (obj instanceof Tuple ? null : onList);
      if (!found) throw missing(obj, name);
      return found(obj, ...args);
    }
    if (obj instanceof Uint8Array) {
      const own = obj[name];
      if (typeof own === 'function' && own !== Uint8Array.prototype[name]) return forward(name, obj, args);
      if (!onBytes) throw missing(new Uint8Array(0), name);
      return onBytes(obj instanceof ByteArray ? obj.slice() : obj, ...args);
    }
    return forward(name, obj, args);
  };
};

export const DISPATCHED = [
  'split', 'rsplit', 'splitlines', 'strip', 'lstrip', 'rstrip', 'lower', 'upper', 'casefold', 'title', 'capitalize', 'swapcase',
  'startswith', 'endswith', 'find', 'rfind', 'index', 'rindex', 'count', 'replace', 'join', 'format', 'format_map', 'partition',
  'rpartition', 'removeprefix', 'removesuffix', 'isalnum', 'isalpha', 'isdigit', 'isdecimal', 'isnumeric', 'isspace', 'isupper',
  'islower', 'istitle', 'isprintable', 'isascii', 'isidentifier', 'translate', 'encode', 'zfill', 'ljust', 'rjust', 'center',
  'expandtabs', 'append', 'extend', 'insert', 'pop', 'remove', 'sort', 'reverse', 'clear', 'copy', 'decode', 'hex',
];

export const split = dispatch('split');
export const rsplit = dispatch('rsplit');
export const splitlines = dispatch('splitlines');
export const strip = dispatch('strip');
export const lstrip = dispatch('lstrip');
export const rstrip = dispatch('rstrip');
export const lower = dispatch('lower');
export const upper = dispatch('upper');
export const casefold = dispatch('casefold');
export const title = dispatch('title');
export const capitalize = dispatch('capitalize');
export const swapcase = dispatch('swapcase');
export const startswith = dispatch('startswith');
export const endswith = dispatch('endswith');
export const find = dispatch('find');
export const rfind = dispatch('rfind');
export const index = dispatch('index');
export const rindex = dispatch('rindex');
export const count = dispatch('count');
export const replace = dispatch('replace');
export const join = dispatch('join');
export const format = dispatch('format');
export const format_map = dispatch('format_map');
export const partition = dispatch('partition');
export const rpartition = dispatch('rpartition');
export const removeprefix = dispatch('removeprefix');
export const removesuffix = dispatch('removesuffix');
export const isalnum = dispatch('isalnum');
export const isalpha = dispatch('isalpha');
export const isdigit = dispatch('isdigit');
export const isdecimal = dispatch('isdecimal');
export const isnumeric = dispatch('isnumeric');
export const isspace = dispatch('isspace');
export const isupper = dispatch('isupper');
export const islower = dispatch('islower');
export const istitle = dispatch('istitle');
export const isprintable = dispatch('isprintable');
export const isascii = dispatch('isascii');
export const isidentifier = dispatch('isidentifier');
export const translate = dispatch('translate');
export const encode = dispatch('encode');
export const zfill = dispatch('zfill');
export const ljust = dispatch('ljust');
export const rjust = dispatch('rjust');
export const center = dispatch('center');
export const expandtabs = dispatch('expandtabs');
export const append = dispatch('append');
export const extend = dispatch('extend');
export const insert = dispatch('insert');
export const pop = dispatch('pop');
export const remove = dispatch('remove');
export const sort = dispatch('sort');
export const reverse = dispatch('reverse');
export const clear = dispatch('clear');
export const copy = dispatch('copy');
export const decode = dispatch('decode');
export const hex = dispatch('hex');
const number = (name, run) => (obj, ...args) => (typeof obj === 'number' || typeof obj === 'boolean' ? run(Number(obj), ...args) : forward(name, obj, args));
export const to_bytes = number('to_bytes', intToBytes);
export const is_integer = number('is_integer', (x) => Number.isInteger(x));
export const bit_length = number('bit_length', (x) => (x === 0 ? 0 : Math.abs(x).toString(2).length));
export const bit_count = number('bit_count', (x) => Math.abs(x).toString(2).replaceAll('0', '').length);

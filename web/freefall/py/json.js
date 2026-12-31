import { Dict, Tuple, TypeError, ValueError, cls, takeKw } from './core.js';
import { repr } from './format.js';
import { decode } from './str.js';

export const JSONDecodeError = cls(
  class JSONDecodeError extends ValueError {
    __init__(msg, doc = '', pos = 0) {
      const lineno = doc.slice(0, pos).split('\n').length;
      const colno = pos - doc.lastIndexOf('\n', pos - 1);
      super.__init__(`${msg}: line ${lineno} column ${colno} (char ${pos})`);
      this.msg = msg;
      this.doc = doc;
      this.pos = pos;
      this.lineno = lineno;
      this.colno = colno;
    }
  },
);

const quoteText = (text, ascii) => {
  const out = JSON.stringify(text);
  if (!ascii) return out;
  return out.replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
};
const number = (value) => {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Infinity) return 'Infinity';
  if (value === -Infinity) return '-Infinity';
  return String(value);
};
const keyText = (key) => {
  if (typeof key === 'string' || key instanceof String) return String(key);
  if (key === null) return 'null';
  if (key === true) return 'true';
  if (key === false) return 'false';
  if (typeof key === 'number') return number(key);
  throw new TypeError(`keys must be str, int, float, bool or None, not ${key.constructor?.name}`);
};

export const dumps = (value, ...args) => {
  const named = takeKw(args) ?? {};
  const ascii = named.ensure_ascii ?? true;
  const indent = named.indent ?? null;
  const pad = indent === null ? null : typeof indent === 'string' ? indent : ' '.repeat(indent);
  const [item, colon] = named.separators ?? [pad === null ? ', ' : ',', ': '];
  const seen = new Set();
  const encode = (v, depth) => {
    if (v === null || v === undefined) return 'null';
    if (v === true) return 'true';
    if (v === false) return 'false';
    if (typeof v === 'number') {
      if (named.allow_nan === false && !Number.isFinite(v)) throw new ValueError(`Out of range float values are not JSON compliant: ${number(v).toLowerCase().replace('infinity', 'inf')}`);
      return number(v);
    }
    if (typeof v === 'string') return quoteText(v, ascii);
    if (v instanceof String) return quoteText(String(v), ascii);
    let entries = null;
    let list = null;
    if (Array.isArray(v)) list = v;
    else if (v instanceof Dict || v.__mapping__) entries = v.items().map(([k, x]) => [k, x]);
    else if (Object.getPrototypeOf(v) === Object.prototype) entries = Object.entries(v).filter(([, x]) => x !== undefined);
    else if (named.default) return encode(named.default(v), depth);
    else throw new TypeError(`Object of type ${v.__class__?.__name__ ?? v.constructor?.name} is not JSON serializable`);
    if (seen.has(v)) throw new ValueError('Circular reference detected');
    seen.add(v);
    const open = list ? '[' : '{';
    const close = list ? ']' : '}';
    if (entries && named.sort_keys) entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const parts = list ? list.map((x) => encode(x, depth + 1)) : entries.map(([k, x]) => quoteText(keyText(k), ascii) + colon + encode(x, depth + 1));
    seen.delete(v);
    if (!parts.length) return open + close;
    if (pad === null) return open + parts.join(item) + close;
    const inner = `\n${pad.repeat(depth + 1)}`;
    return open + inner + parts.join(item + inner) + `\n${pad.repeat(depth)}` + close;
  };
  return encode(value, 0);
};
export const dump = (value, file, ...args) => {
  file.write(dumps(value, ...args));
};

const revive = (value, hook) => {
  if (Array.isArray(value)) return value.map((v) => revive(v, hook));
  if (value === null || typeof value !== 'object') return value;
  const out = new Dict();
  for (const [k, v] of Object.entries(value)) out.set(k, revive(v, hook));
  return hook ? hook(out) : out;
};

const whitespace = /[ \t\n\r]*/y;
const skip = (text, at) => {
  whitespace.lastIndex = at;
  whitespace.exec(text);
  return whitespace.lastIndex;
};
const stringAt = /"(?:[^"\\\u0000-\u001f]|\\["\\/bfnrt]|\\u[0-9a-fA-F]{4})*"/y;
const looseStringAt = /"(?:[^"\\]|\\["\\/bfnrt]|\\u[0-9a-fA-F]{4})*"/y;
const stringError = (text, at, strict) => {
  for (let i = at + 1; i < text.length; i++) {
    const c = text[i];
    if (c === '"') break;
    if (c === '\\') {
      const escape = text[i + 1];
      if (escape === undefined) break;
      if (escape === 'u') {
        if (!/^[0-9a-fA-F]{4}/.test(text.slice(i + 2, i + 6))) return new JSONDecodeError('Invalid \\uXXXX escape', text, i + 1);
        i += 5;
      } else if ('"\\/bfnrt'.includes(escape)) i++;
      else return new JSONDecodeError('Invalid \\escape', text, i);
    } else if (strict && c <= '\u001f') return new JSONDecodeError('Invalid control character at', text, i);
  }
  return new JSONDecodeError('Unterminated string starting at', text, at);
};
const controls = /[\u0000-\u001f]/g;
const numberAt = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const words = [
  ['true', true],
  ['false', false],
  ['null', null],
  ['NaN', NaN],
  ['Infinity', Infinity],
  ['-Infinity', -Infinity],
];
const scan = (text, at, hook, pairsHook, strict = true) => {
  const c = text[at];
  if (c === '"') {
    const pattern = strict ? stringAt : looseStringAt;
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    if (!found) throw stringError(text, at, strict);
    return [JSON.parse(strict ? found[0] : found[0].replace(controls, (x) => `\\u${x.charCodeAt(0).toString(16).padStart(4, '0')}`)), pattern.lastIndex];
  }
  if (c === '{' || c === '[') {
    const object = c === '{';
    const end = object ? '}' : ']';
    const items = [];
    let i = skip(text, at + 1);
    if (text[i] !== end) {
      for (;;) {
        if (object) {
          if (text[i] !== '"') throw new JSONDecodeError('Expecting property name enclosed in double quotes', text, i);
          const [key, after] = scan(text, i, undefined, undefined, strict);
          i = skip(text, after);
          if (text[i] !== ':') throw new JSONDecodeError("Expecting ':' delimiter", text, i);
          const [value, next] = scan(text, skip(text, i + 1), hook, pairsHook, strict);
          items.push([key, value]);
          i = skip(text, next);
        } else {
          const [value, next] = scan(text, i, hook, pairsHook, strict);
          items.push(value);
          i = skip(text, next);
        }
        if (text[i] === end) break;
        if (text[i] !== ',') throw new JSONDecodeError("Expecting ',' delimiter", text, i);
        const comma = i;
        i = skip(text, i + 1);
        if (text[i] === end) throw new JSONDecodeError(`Illegal trailing comma before end of ${object ? 'object' : 'array'}`, text, comma);
      }
    }
    if (!object) return [items, i + 1];
    if (pairsHook) return [pairsHook(items.map(([k, v]) => tupleOf(k, v))), i + 1];
    const out = new Dict(items);
    return [hook ? hook(out) : out, i + 1];
  }
  for (const [word, value] of words) if (text.startsWith(word, at)) return [value, at + word.length];
  numberAt.lastIndex = at;
  const found = numberAt.exec(text);
  if (found) return [Number(found[0]), numberAt.lastIndex];
  throw new JSONDecodeError('Expecting value', text, at);
};
const tupleOf = (a, b) => {
  const out = new Tuple();
  out.push(a, b);
  return out;
};

export const loads = (source, ...args) => {
  const named = takeKw(args) ?? {};
  let text = source;
  if (source instanceof Uint8Array) text = decode(source);
  else if (source instanceof String) text = String(source);
  else if (typeof source !== 'string') throw new TypeError(`the JSON object must be str, bytes or bytearray, not ${repr(source)}`);
  if (text.startsWith('\ufeff')) throw new JSONDecodeError('Unexpected UTF-8 BOM (decode using utf-8-sig)', text, 0);
  return parse(text, named);
};
const parse = (text, options) => {
  const [value, end] = scan(text, skip(text, 0), options.object_hook, options.object_pairs_hook, options.strict ?? true);
  if (skip(text, end) !== text.length) throw new JSONDecodeError('Extra data', text, skip(text, end));
  return value;
};
export const load = (file, ...args) => loads(file.read(), ...args);

export const JSONDecoder = cls(
  class JSONDecoder {
    constructor(...args) {
      this.options = takeKw(args) ?? {};
    }
    decode(text) {
      return parse(text, this.options);
    }
    raw_decode(text, at = 0) {
      const [value, end] = scan(text, at, this.options.object_hook, this.options.object_pairs_hook, this.options.strict ?? true);
      const out = new Tuple();
      out.push(value, end);
      return out;
    }
  },
);
export const fromPlain = (value) => revive(value);

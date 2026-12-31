import { Exception, cls, iter, tup } from './core.js';

export const error = cls(class error extends Exception {});
const SIZES = { x: 1, c: 1, b: 1, B: 1, '?': 1, h: 2, H: 2, i: 4, I: 4, l: 4, L: 4, q: 8, Q: 8, f: 4, d: 8, s: 1 };
const parse = (format) => {
  const order = '<>!=@'.includes(format[0]) ? format[0] : '@';
  const little = order === '<' || order === '=' || order === '@';
  const items = [];
  for (const m of format.replace(/^[<>!=@]/, '').matchAll(/(\d*)([a-zA-Z?])/g)) {
    const count = m[1] === '' ? 1 : Number(m[1]);
    if (!(m[2] in SIZES)) throw new error('bad char in struct format');
    if (m[2] === 's') items.push(['s', count]);
    else for (let i = 0; i < count; i++) items.push([m[2], 1]);
  }
  return { little, items, size: items.reduce((total, [c, n]) => total + SIZES[c] * n, 0) };
};
const GET = { b: 'getInt8', B: 'getUint8', '?': 'getUint8', h: 'getInt16', H: 'getUint16', i: 'getInt32', I: 'getUint32', l: 'getInt32', L: 'getUint32', q: 'getBigInt64', Q: 'getBigUint64', f: 'getFloat32', d: 'getFloat64' };
const read = ({ little, items }, view, bytes, offset) => {
  const out = [];
  let at = offset;
  for (const [c, n] of items) {
    if (c === 's' || c === 'c') out.push(bytes.slice(at, at + n));
    else if (c !== 'x') {
      const value = view[GET[c]](at, little);
      out.push(c === '?' ? Boolean(value) : Number(value));
    }
    at += SIZES[c] * n;
  }
  return tup(...out);
};
const write = ({ little, items, size }, values) => {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  let at = 0;
  let i = 0;
  for (const [c, n] of items) {
    if (c === 's' || c === 'c') bytes.set(values[i++].slice(0, n), at);
    else if (c !== 'x') {
      const value = values[i++];
      const set = `set${GET[c].slice(3)}`;
      if (c !== 'f' && c !== 'd') {
        const bits = BigInt(SIZES[c] * 8);
        const signed = 'bhilq'.includes(c);
        const low = signed ? -(1n << (bits - 1n)) : 0n;
        const high = signed ? (1n << (bits - 1n)) - 1n : (1n << bits) - 1n;
        const whole = BigInt(Math.trunc(Number(value)));
        if (whole < low || whole > high) throw new error(`'${c}' format requires ${low} <= number <= ${high}`);
        view[set](at, c === 'q' || c === 'Q' ? whole : Number(whole), little);
      } else view[set](at, value, little);
    }
    at += SIZES[c] * n;
  }
  return bytes;
};
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
export const Struct = cls(
  class Struct {
    constructor(format) {
      this.format = format;
      this.spec = parse(format);
      this.size = this.spec.size;
    }
    pack(...values) {
      if (values.length !== this.spec.items.filter(([c]) => c !== 'x').length) throw new error('pack expected a different number of items');
      return write(this.spec, values);
    }
    unpack(data) {
      const bytes = new Uint8Array(iter(data));
      if (bytes.length !== this.size) throw new error(`unpack requires a buffer of ${this.size} bytes`);
      return read(this.spec, viewOf(bytes), bytes, 0);
    }
    pack_into(buffer, offset, ...values) {
      const at = offset < 0 ? offset + buffer.length : offset;
      if (at < 0 || buffer.length - at < this.size) throw new error(`pack_into requires a buffer of at least ${at + this.size} bytes`);
      buffer.set(this.pack(...values), at);
    }
    unpack_from(data, offset = 0) {
      if (data.length - offset < this.size) throw new error(`unpack_from requires a buffer of at least ${offset + this.size} bytes`);
      return read(this.spec, viewOf(data), data, offset);
    }
  },
);
export const pack = (format, ...values) => new Struct(format).pack(...values);
export const unpack = (format, data) => new Struct(format).unpack(data);
export const pack_into = (format, buffer, offset, ...values) => new Struct(format).pack_into(buffer, offset, ...values);
export const unpack_from = (format, data, offset = 0) => new Struct(format).unpack_from(data, offset);
export const calcsize = (format) => parse(format).size;

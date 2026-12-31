import { OverflowError, TypeError, ValueError, iter } from './core.js';

const kinds = {
  b: [Int8Array, -128, 127],
  B: [Uint8Array, 0, 255],
  h: [Int16Array, -32768, 32767],
  H: [Uint16Array, 0, 65535],
  i: [Int32Array, -2147483648, 2147483647],
  I: [Uint32Array, 0, 4294967295],
  l: [Int32Array, -2147483648, 2147483647],
  L: [Uint32Array, 0, 4294967295],
  f: [Float32Array],
  d: [Float64Array],
};
const little = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

class PyArray extends Array {
  static get [Symbol.species]() {
    return Array;
  }
  get typecode() {
    return this.constructor.code;
  }
  get itemsize() {
    return this.constructor.Kind.BYTES_PER_ELEMENT;
  }
  _checked(value) {
    const [, low, high] = kinds[this.typecode];
    const number = typeof value === 'boolean' ? Number(value) : value;
    if (typeof number !== 'number' || (low !== undefined && !Number.isInteger(number))) throw new TypeError(low === undefined ? 'must be real number' : 'array item must be an integer');
    if (low !== undefined && (number < low || number > high)) throw new OverflowError(`${this.typecode} value is out of range`);
    return this.typecode === 'f' ? Math.fround(number) : number;
  }
  append(value) {
    this.push(this._checked(value));
  }
  extend(values) {
    for (const value of [...iter(values)]) this.append(value);
  }
  fromlist(values) {
    this.extend(values);
  }
  frombytes(data) {
    const size = this.itemsize;
    if (data.length % size) throw new ValueError('bytes length not a multiple of item size');
    const copy = Uint8Array.from(data);
    if (!little) for (let at = 0; at < copy.length; at += size) copy.subarray(at, at + size).reverse();
    for (const value of new this.constructor.Kind(copy.buffer)) this.push(value);
  }
  tobytes() {
    const out = new Uint8Array(this.constructor.Kind.from(this).buffer);
    const size = this.itemsize;
    if (!little) for (let at = 0; at < out.length; at += size) out.subarray(at, at + size).reverse();
    return out;
  }
  byteswap() {
    const bytes = this.tobytes();
    for (let at = 0; at < bytes.length; at += this.itemsize) bytes.subarray(at, at + this.itemsize).reverse();
    this.length = 0;
    this.frombytes(bytes);
  }
  tolist() {
    return Array.from(this);
  }
  __repr__() {
    return this.length ? `array('${this.typecode}', [${this.join(', ')}])` : `array('${this.typecode}')`;
  }
}

const classes = new Map(
  Object.entries(kinds).map(([code, [Kind]]) => {
    const made = class extends PyArray {};
    Object.defineProperty(made, 'name', { value: 'array' });
    made.code = code;
    made.Kind = Kind;
    return [code, made];
  }),
);

export const array = (code, source) => {
  const Made = classes.get(code);
  if (!Made) throw new ValueError('bad typecode (must be b, B, u, h, H, i, I, l, L, q, Q, f or d)');
  const out = new Made();
  if (source === undefined) return out;
  if (source instanceof Uint8Array) out.frombytes(source);
  else out.extend(source);
  return out;
};

import { Dict, TypeError, ValueError, takeKw } from './core.js';

const encoder = new TextEncoder();
const number = (kind, size, tag, value) => {
  const out = new Uint8Array(size + 1);
  out[0] = tag;
  new DataView(out.buffer)[kind](1, value);
  return out;
};
const length = (n, small, limit, tags) => {
  if (small !== null && n < limit) return [Uint8Array.of(small | n)];
  if (tags[0] !== null && n < 0x100) return [Uint8Array.of(tags[0], n)];
  if (n < 0x10000) return [number('setUint16', 2, tags[1], n)];
  return [number('setUint32', 4, tags[2], n)];
};
const pack = (v, out) => {
  if (v === null || v === undefined) out.push(Uint8Array.of(0xc0));
  else if (typeof v === 'boolean') out.push(Uint8Array.of(v ? 0xc3 : 0xc2));
  else if (typeof v === 'number') {
    if (!Number.isInteger(v)) out.push(number('setFloat64', 8, 0xcb, v));
    else if (v >= 0 && v < 128) out.push(Uint8Array.of(v));
    else if (v < 0 && v >= -32) out.push(Uint8Array.of(v & 0xff));
    else if (v >= 0) out.push(v < 0x100 ? Uint8Array.of(0xcc, v) : v < 0x10000 ? number('setUint16', 2, 0xcd, v) : v < 0x100000000 ? number('setUint32', 4, 0xce, v) : number('setBigUint64', 8, 0xcf, BigInt(v)));
    else out.push(v >= -0x80 ? number('setInt8', 1, 0xd0, v) : v >= -0x8000 ? number('setInt16', 2, 0xd1, v) : v >= -0x80000000 ? number('setInt32', 4, 0xd2, v) : number('setBigInt64', 8, 0xd3, BigInt(v)));
  } else if (typeof v === 'string') {
    const bytes = encoder.encode(v);
    out.push(...length(bytes.length, 0xa0, 32, [0xd9, 0xda, 0xdb]), bytes);
  } else if (v instanceof Uint8Array) out.push(...length(v.length, null, 0, [0xc4, 0xc5, 0xc6]), v);
  else if (Array.isArray(v)) {
    out.push(...length(v.length, 0x90, 16, [null, 0xdc, 0xdd]));
    for (const item of v) pack(item, out);
  } else if (v instanceof Dict) {
    out.push(...length(v.size, 0x80, 16, [null, 0xde, 0xdf]));
    for (const [k, value] of v.items()) {
      pack(k, out);
      pack(value, out);
    }
  } else throw new TypeError(`can not serialize '${v.constructor?.name}' object`);
};
export const packb = (value, ...args) => {
  takeKw(args);
  const out = [];
  pack(value, out);
  const all = new Uint8Array(out.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of out) {
    all.set(c, at);
    at += c.length;
  }
  return all;
};
export const unpackb = (data, ...args) => {
  takeKw(args);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let at = 0;
  const need = (n) => {
    if (at + n > data.length) throw new ValueError('Unpack failed: incomplete input');
  };
  const take = (kind, size) => {
    need(size);
    const value = view[kind](at);
    at += size;
    return Number(value);
  };
  const text = (n) => {
    need(n);
    const value = new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(at, at + n));
    at += n;
    return value;
  };
  const bin = (n) => {
    need(n);
    const value = data.slice(at, at + n);
    at += n;
    return value;
  };
  const array = (n) => Array.from({ length: n }, () => read());
  const map = (n) => {
    const out = new Dict();
    for (let i = 0; i < n; i++) {
      const key = read();
      out.set(key, read());
    }
    return out;
  };
  const read = () => {
    const tag = take('getUint8', 1);
    if (tag < 0x80) return tag;
    if (tag >= 0xe0) return tag - 256;
    if ((tag & 0xf0) === 0x80) return map(tag & 15);
    if ((tag & 0xf0) === 0x90) return array(tag & 15);
    if ((tag & 0xe0) === 0xa0) return text(tag & 31);
    switch (tag) {
      case 0xc0: return null;
      case 0xc2: return false;
      case 0xc3: return true;
      case 0xc4: return bin(take('getUint8', 1));
      case 0xc5: return bin(take('getUint16', 2));
      case 0xc6: return bin(take('getUint32', 4));
      case 0xca: return take('getFloat32', 4);
      case 0xcb: return take('getFloat64', 8);
      case 0xcc: return take('getUint8', 1);
      case 0xcd: return take('getUint16', 2);
      case 0xce: return take('getUint32', 4);
      case 0xcf: return take('getBigUint64', 8);
      case 0xd0: return take('getInt8', 1);
      case 0xd1: return take('getInt16', 2);
      case 0xd2: return take('getInt32', 4);
      case 0xd3: return take('getBigInt64', 8);
      case 0xd9: return text(take('getUint8', 1));
      case 0xda: return text(take('getUint16', 2));
      case 0xdb: return text(take('getUint32', 4));
      case 0xdc: return array(take('getUint16', 2));
      case 0xdd: return array(take('getUint32', 4));
      case 0xde: return map(take('getUint16', 2));
      case 0xdf: return map(take('getUint32', 4));
      default: throw new ValueError('Unpack failed: unsupported type');
    }
  };
  const value = read();
  if (at !== data.length) throw new ValueError('Unpack failed: extra data');
  return value;
};

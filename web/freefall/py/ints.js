import { OverflowError, ValueError, iter, takeKw } from './core.js';

const order = (value) => {
  if (value !== 'big' && value !== 'little') throw new ValueError("byteorder must be either 'little' or 'big'");
  return value === 'little';
};

export const intToBytes = (value, ...args) => {
  const named = takeKw(args) ?? {};
  const length = args[0] ?? named.length ?? 1;
  const little = order(args[1] ?? named.byteorder ?? 'big');
  if (length < 0) throw new ValueError('length argument must be non-negative');
  let rest = BigInt(value);
  const span = 1n << BigInt(8 * length);
  if (!named.signed && rest < 0n) throw new OverflowError("can't convert negative int to unsigned");
  const top = named.signed ? span >> 1n : span;
  if (rest >= top || (named.signed && rest < -top && rest !== 0n)) throw new OverflowError('int too big to convert');
  if (rest < 0n) rest += span;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    out[little ? i : length - 1 - i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
};

export const intFromBytes = (bytes, ...args) => {
  const named = takeKw(args) ?? {};
  const little = order(args[0] ?? named.byteorder ?? 'big');
  const data = bytes instanceof Uint8Array ? bytes : Uint8Array.from(iter(bytes));
  let out = 0n;
  for (let i = 0; i < data.length; i++) out = (out << 8n) | BigInt(data[little ? data.length - 1 - i : i]);
  if (named.signed && data.length && out >= 1n << BigInt(8 * data.length - 1)) out -= 1n << BigInt(8 * data.length);
  return Number(out);
};

import { Buffer as Base, SlowBuffer, INSPECT_MAX_BYTES, kMaxLength } from 'npm:buffer';

const URL_SAFE = /^base64url$/i;
const toSafe = (text) => text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const fromSafe = (text) => String(text).replaceAll('-', '+').replaceAll('_', '/');

const { toString, write } = Base.prototype;
const { from, byteLength, isEncoding, alloc, concat } = Base;

Base.prototype.toString = function (encoding, start, end) {
  return URL_SAFE.test(encoding) ? toSafe(toString.call(this, 'base64', start, end)) : toString.apply(this, arguments);
};
Base.prototype.write = function (text, offset, length, encoding) {
  const at = [offset, length, encoding].findIndex((each) => typeof each === 'string' && URL_SAFE.test(each));
  if (at < 0) return write.apply(this, arguments);
  const args = [fromSafe(text), offset, length, encoding].slice(0, at + 2);
  args[at + 1] = 'base64';
  return write.apply(this, args);
};
Base.from = (value, encoding, length) => (typeof value === 'string' && URL_SAFE.test(encoding) ? from(fromSafe(value), 'base64') : from(value, encoding, length));
Base.byteLength = (value, encoding) => (typeof value === 'string' && URL_SAFE.test(encoding) ? byteLength(fromSafe(value), 'base64') : byteLength(value, encoding));
Base.isEncoding = (encoding) => URL_SAFE.test(encoding) || isEncoding(encoding);
Base.alloc = (size, fill, encoding) => (typeof fill === 'string' && URL_SAFE.test(encoding) ? alloc(size, fromSafe(fill), 'base64') : alloc(size, fill, encoding));

const fatal = new TextDecoder('utf-8', { fatal: true });
export const isUtf8 = (bytes) => {
  try {
    fatal.decode(bytes);
    return true;
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
};
export const isAscii = (bytes) => bytes.every((byte) => byte < 128);
export const Buffer = Base;
export const constants = { MAX_LENGTH: kMaxLength, MAX_STRING_LENGTH: 2 ** 29 - 24 };
export const atob = globalThis.atob.bind(globalThis);
export const btoa = globalThis.btoa.bind(globalThis);
export const Blob = globalThis.Blob;
export const File = globalThis.File;
export { SlowBuffer, INSPECT_MAX_BYTES, kMaxLength, concat };
export default { Buffer, SlowBuffer, INSPECT_MAX_BYTES, kMaxLength, constants, isUtf8, isAscii, atob, btoa, Blob: globalThis.Blob, File: globalThis.File };

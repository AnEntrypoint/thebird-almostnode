import { codedError } from '../arg-errors.js';

const ENCODING_NAMES = { utf8: 'utf8', 'utf-8': 'utf8', utf16le: 'utf16le', 'utf-16le': 'utf16le', ucs2: 'utf16le', 'ucs-2': 'utf16le', latin1: 'latin1', binary: 'latin1', ascii: 'ascii', hex: 'hex', base64: 'base64', base64url: 'base64url' };
const CHARS_AT_ONCE = 8192;
const HEX_PAIRS = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, '0'));
const HEX_VALUES = new Int8Array(128).fill(-1);
for (const [value, digit] of [...'0123456789abcdef'].entries()) {
  HEX_VALUES[digit.charCodeAt(0)] = value;
  HEX_VALUES[digit.toUpperCase().charCodeAt(0)] = value;
}
const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export const encodingNamed = (name) => (typeof name === 'string' ? ENCODING_NAMES[name] ?? ENCODING_NAMES[name.toLowerCase()] : undefined);

export const unknownEncoding = (name) => codedError(TypeError, 'ERR_UNKNOWN_ENCODING', `Unknown encoding: ${String(name)}`);

const charsOf = (codes) => {
  if (codes.length <= CHARS_AT_ONCE) return String.fromCharCode.apply(null, codes);
  let text = '';
  for (let at = 0; at < codes.length; at += CHARS_AT_ONCE) text += String.fromCharCode.apply(null, codes.subarray(at, at + CHARS_AT_ONCE));
  return text;
};

const latin1Bytes = (text) => {
  const bytes = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at++) bytes[at] = text.charCodeAt(at);
  return bytes;
};

const utf16Bytes = (text) => {
  const units = new Uint16Array(text.length);
  for (let at = 0; at < text.length; at++) units[at] = text.charCodeAt(at);
  return new Uint8Array(units.buffer);
};

const hexBytes = (text) => {
  const bytes = new Uint8Array(text.length >>> 1);
  for (let at = 0; at < bytes.length; at++) {
    const high = HEX_VALUES[text.charCodeAt(at * 2)] ?? -1;
    const low = HEX_VALUES[text.charCodeAt(at * 2 + 1)] ?? -1;
    if (high < 0 || low < 0) return bytes.subarray(0, at);
    bytes[at] = (high << 4) | low;
  }
  return bytes;
};

const base64Bytes = (text) => {
  const end = text.indexOf('=');
  const digits = (end === -1 ? text : text.slice(0, end)).replaceAll('-', '+').replaceAll('_', '/').replace(/[^A-Za-z0-9+/]+/g, '');
  return latin1Bytes(atob(digits.length % 4 === 1 ? digits.slice(0, -1) : digits));
};

const base64Length = (text) => {
  let length = text.length;
  if (text.endsWith('=')) length--;
  if (length > 1 && text[length - 1] === '=') length--;
  return (length * 3) >>> 2;
};

const hexText = (bytes) => {
  let text = '';
  for (let at = 0; at < bytes.length; at++) text += HEX_PAIRS[bytes[at]];
  return text;
};

const base64Text = (bytes) => btoa(charsOf(bytes));

const utf16Text = (bytes) => {
  const units = new Uint16Array(bytes.length >>> 1);
  for (let at = 0; at < units.length; at++) units[at] = bytes[at * 2] | (bytes[at * 2 + 1] << 8);
  return charsOf(units);
};

export const ENCODINGS = {
  utf8: { bytes: (text) => utf8Encoder.encode(text), text: (bytes) => utf8Decoder.decode(bytes), length: (text) => utf8Encoder.encode(text).length, unit: 1 },
  utf16le: { bytes: utf16Bytes, text: utf16Text, length: (text) => text.length * 2, unit: 2 },
  latin1: { bytes: latin1Bytes, text: charsOf, length: (text) => text.length, unit: 1 },
  ascii: { bytes: latin1Bytes, text: (bytes) => charsOf(Uint8Array.from(bytes, (byte) => byte & 0x7f)), length: (text) => text.length, unit: 1 },
  hex: { bytes: hexBytes, text: hexText, length: (text) => text.length >>> 1, unit: 1 },
  base64: { bytes: base64Bytes, text: base64Text, length: base64Length, unit: 1 },
  base64url: { bytes: base64Bytes, text: (bytes) => base64Text(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''), length: base64Length, unit: 1 },
};

export const writtenInto = (target, text, encoding, offset, length) => {
  const space = Uint8Array.prototype.subarray.call(target, offset, offset + length);
  if (encoding === 'utf8') return utf8Encoder.encodeInto(text, space).written;
  const codec = ENCODINGS[encoding];
  const bytes = codec.bytes(text);
  const count = Math.min(bytes.length, space.length - (space.length % codec.unit));
  space.set(bytes.subarray(0, count));
  return count;
};

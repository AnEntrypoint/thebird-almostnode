import { argTypeError, codedError, integerArg, numberArg, quoted, rangeError } from '../arg-errors.js';
import { ENCODINGS, encodingNamed, unknownEncoding, writtenInto } from './buffer-text.js';
import { addNumbers } from './buffer-numbers.js';

export const kMaxLength = Number.MAX_SAFE_INTEGER;
export const kStringMaxLength = 536870888;
export const INSPECT_MAX_BYTES = 50;
const BYTES = 'an instance of Buffer or Uint8Array';
const SOURCES = 'of type string or an instance of Buffer, ArrayBuffer, or Array or an Array-like Object';

class FastBuffer extends Uint8Array {
  constructor(source, byteOffset, length) {
    super(source, byteOffset, length);
  }
}

const isMemory = (value) => value instanceof ArrayBuffer || (typeof value?.byteLength === 'number' && /^\[object (Shared)?ArrayBuffer\]$/.test(Object.prototype.toString.call(value)));

const isBytes = (value) => value instanceof Uint8Array || Object.prototype.toString.call(value) === '[object Uint8Array]';

const bufferOver = (bytes) => new FastBuffer(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const outsideBuffer = (name) => codedError(RangeError, 'ERR_BUFFER_OUT_OF_BOUNDS', name ? `"${name}" is outside of buffer bounds` : 'Attempt to access memory outside buffer bounds');

const fromText = (text, encoding) => {
  if (typeof encoding !== 'string' || encoding === '') return bufferOver(ENCODINGS.utf8.bytes(text));
  const name = encodingNamed(encoding);
  if (!name) throw unknownEncoding(encoding);
  return bufferOver(ENCODINGS[name].bytes(text));
};

const fromMemory = (memory, byteOffset, length) => {
  const start = Number(byteOffset) || 0;
  const room = memory.byteLength - start;
  if (room < 0) throw outsideBuffer('offset');
  if (length === undefined) return new FastBuffer(memory, start, room);
  const size = Number(length) > 0 ? Number(length) : 0;
  if (size > room) throw outsideBuffer('length');
  return new FastBuffer(memory, start, size);
};

const fromList = (list) => {
  if (!(list.length > 0)) return new FastBuffer(0);
  const buffer = new FastBuffer(list.length);
  buffer.set(list);
  return buffer;
};

const fromObject = (value) => {
  if (value.length !== undefined || isMemory(value.buffer)) return typeof value.length === 'number' ? fromList(value) : new FastBuffer(0);
  return value.type === 'Buffer' && Array.isArray(value.data) ? fromList(value.data) : null;
};

export function Buffer(value, encodingOrOffset, length) {
  if (typeof value !== 'number') return Buffer.from(value, encodingOrOffset, length);
  if (typeof encodingOrOffset === 'string') throw argTypeError('string', 'of type string', value);
  return Buffer.alloc(value);
}

const filled = (buffer, value, offset, end, encoding) => {
  if (typeof value === 'string') {
    if (offset === undefined || typeof offset === 'string') return filledWithText(buffer, value, 0, buffer.length, offset ?? encoding);
    if (typeof end === 'string') return filledWithText(buffer, value, offset, buffer.length, end);
    return filledWithText(buffer, value, offset, end, encoding);
  }
  const [start, stop] = placeOf(buffer, offset, end);
  if (start >= stop) return buffer;
  if (ArrayBuffer.isView(value)) return repeated(buffer, new Uint8Array(value.buffer, value.byteOffset, value.byteLength), start, stop, value);
  return Uint8Array.prototype.fill.call(buffer, value & 0xff, start, stop);
};

const placeOf = (buffer, offset, end) => {
  if (offset === undefined) return [0, buffer.length];
  numberArg(offset, 'offset', 0, kMaxLength);
  return [offset, end === undefined ? buffer.length : numberArg(end, 'end', 0, buffer.length)];
};

const filledWithText = (buffer, text, offset, end, encoding) => {
  const name = encoding === undefined || encoding === null || encoding === '' ? 'utf8' : encodingNamed(encoding);
  if (!name && typeof encoding !== 'string') throw argTypeError('encoding', 'of type string', encoding);
  if (!name) throw unknownEncoding(encoding);
  const [start, stop] = placeOf(buffer, offset, end);
  if (start >= stop) return buffer;
  if (text === '') return Uint8Array.prototype.fill.call(buffer, 0, start, stop);
  return repeated(buffer, ENCODINGS[name].bytes(text), start, stop, text);
};

const repeated = (buffer, pattern, start, stop, value) => {
  if (!pattern.length) throw codedError(TypeError, 'ERR_INVALID_ARG_VALUE', `The argument 'value' is invalid. Received ${typeof value === 'string' ? quoted(value) : '<Buffer >'}`);
  if (pattern.length === 1) return Uint8Array.prototype.fill.call(buffer, pattern[0], start, stop);
  const place = Uint8Array.prototype.subarray.call(buffer, start, stop);
  place.set(pattern.subarray(0, place.length));
  for (let done = Math.min(pattern.length, place.length); done < place.length; done *= 2) place.copyWithin(done, 0, done);
  return buffer;
};

const copied = (source, target, targetStart, sourceStart, sourceEnd) => {
  const count = Math.min(sourceEnd - sourceStart, target.byteLength - targetStart, source.byteLength - sourceStart);
  if (count <= 0) return 0;
  const from = new Uint8Array(source.buffer, source.byteOffset + sourceStart, count);
  new Uint8Array(target.buffer, target.byteOffset, target.byteLength).set(from, targetStart);
  return count;
};

const ordered = (one, other) => {
  const length = Math.min(one.length, other.length);
  for (let at = 0; at < length; at++) if (one[at] !== other[at]) return one[at] < other[at] ? -1 : 1;
  return Math.sign(one.length - other.length);
};

Buffer.poolSize = 65536;
Buffer.from = function from(value, encodingOrOffset, length) {
  if (typeof value === 'string') return fromText(value, encodingOrOffset);
  if (typeof value === 'object' && value !== null) {
    if (isMemory(value)) return fromMemory(value, encodingOrOffset, length);
    const plain = value.valueOf?.();
    if (plain != null && plain !== value && (typeof plain === 'string' || typeof plain === 'object')) return Buffer.from(plain, encodingOrOffset, length);
    const buffer = fromObject(value);
    if (buffer) return buffer;
    const primitive = typeof value[Symbol.toPrimitive] === 'function' ? value[Symbol.toPrimitive]('string') : null;
    if (typeof primitive === 'string') return fromText(primitive, encodingOrOffset);
  }
  throw argTypeError('first argument', SOURCES, value);
};
Buffer.copyBytesFrom = function copyBytesFrom(view, offset, length) {
  if (!ArrayBuffer.isView(view) || view instanceof DataView) throw argTypeError('view', 'an instance of TypedArray', view);
  const start = offset === undefined ? 0 : integerArg(offset, 'offset', 0);
  const count = length === undefined ? view.length : integerArg(length, 'length', 0);
  const part = view.slice(start, start + count);
  return new FastBuffer(part.buffer, part.byteOffset, part.byteLength);
};
Buffer.of = function of(...items) {
  return fromList(items);
};
Buffer.alloc = function alloc(size, fill, encoding) {
  numberArg(size, 'size', 0, kMaxLength);
  const buffer = new FastBuffer(size);
  return fill === undefined || fill === 0 || !(size > 0) ? buffer : filled(buffer, fill, 0, buffer.length, encoding);
};
Buffer.allocUnsafe = function allocUnsafe(size) {
  return new FastBuffer(numberArg(size, 'size', 0, kMaxLength));
};
Buffer.allocUnsafeSlow = function allocUnsafeSlow(size) {
  return new FastBuffer(numberArg(size, 'size', 0, kMaxLength));
};
Buffer.isBuffer = function isBuffer(value) {
  return value instanceof Buffer;
};
Buffer.compare = function compare(buf1, buf2) {
  if (!isBytes(buf1)) throw argTypeError('buf1', BYTES, buf1);
  if (!isBytes(buf2)) throw argTypeError('buf2', BYTES, buf2);
  return buf1 === buf2 ? 0 : ordered(buf1, buf2);
};
Buffer.isEncoding = function isEncoding(encoding) {
  return encodingNamed(encoding) !== undefined;
};
Buffer.concat = function concat(list, length) {
  if (!Array.isArray(list)) throw argTypeError('list', 'an instance of Array', list);
  if (!list.length) return new FastBuffer(0);
  const size = length === undefined ? list.reduce((sum, part) => sum + (part?.length || 0), 0) : integerArg(length, 'length', 0);
  for (const [at, part] of list.entries()) if (!isBytes(part)) throw argTypeError(`list[${at}]`, BYTES, part);
  const buffer = new FastBuffer(size);
  let done = 0;
  for (const part of list) done += copied(part, buffer, done, 0, part.length);
  return buffer;
};
Buffer.byteLength = function byteLength(string, encoding) {
  if (typeof string === 'string') return ENCODINGS[encodingNamed(encoding) ?? 'utf8'].length(string);
  if (ArrayBuffer.isView(string) || isMemory(string)) return string.byteLength;
  throw argTypeError('string', 'of type string or an instance of Buffer or ArrayBuffer', string);
};
Buffer.stringLength = function stringLength(value, encoding) {
  return bufferOver(value).toString(encoding).length;
};
Object.setPrototypeOf(Buffer, Uint8Array);
Object.defineProperty(Buffer, Symbol.species, { configurable: true, get: () => FastBuffer });
Object.defineProperty(FastBuffer.prototype, 'constructor', { value: Buffer, writable: true, configurable: true });
Buffer.prototype = FastBuffer.prototype;

const wholeNumber = (value) => Math.trunc(Number(value)) || 0;

const boundary = (value, length) => {
  const at = wholeNumber(value);
  return at < 0 ? Math.max(0, at + length) : Math.min(at, length);
};

const searchStart = (length, offset, size, forward) => {
  if (offset < 0) return offset + length >= 0 ? length + offset : forward || size === 0 ? 0 : -1;
  if (offset + size <= length) return offset;
  if (size === 0) return length;
  return forward ? -1 : length - 1;
};

const matchesAt = (bytes, pattern, at) => {
  for (let index = 1; index < pattern.length; index++) if (bytes[at + index] !== pattern[index]) return false;
  return true;
};

const searched = (bytes, pattern, offset, step, forward, rounded = Math.floor) => {
  const start = searchStart(bytes.length, offset, pattern.length, forward);
  if (pattern.length === 0) return start;
  if (start < 0 || pattern.length > bytes.length) return -1;
  const last = bytes.length - pattern.length;
  if (!forward) {
    for (let at = Math.floor(Math.min(start, last) / step) * step; at >= 0; at -= step) if (bytes[at] === pattern[0] && matchesAt(bytes, pattern, at)) return at;
    return -1;
  }
  if (step === 1) {
    for (let at = Uint8Array.prototype.indexOf.call(bytes, pattern[0], start); at !== -1 && at <= last; at = Uint8Array.prototype.indexOf.call(bytes, pattern[0], at + 1)) if (matchesAt(bytes, pattern, at)) return at;
    return -1;
  }
  for (let at = rounded(start / step) * step; at <= last; at += step) if (bytes[at] === pattern[0] && matchesAt(bytes, pattern, at)) return at;
  return -1;
};

const placeIn = (buffer, value, byteOffset, encoding, forward) => {
  const named = typeof byteOffset === 'string' ? byteOffset : encoding;
  const number = typeof byteOffset === 'string' ? NaN : Number(byteOffset);
  const offset = Number.isNaN(number) ? (forward ? 0 : buffer.length) : Math.trunc(Math.max(-0x80000000, Math.min(0x7fffffff, number)));
  if (typeof value === 'number') return searched(buffer, [value & 0xff], offset, 1, forward);
  const name = named === undefined ? 'utf8' : encodingNamed(named);
  const step = name ? ENCODINGS[name].unit : 1;
  if (typeof value === 'string') {
    if (!name) throw unknownEncoding(named);
    return searched(buffer, ENCODINGS[name].bytes(value), offset, step, forward, Math.ceil);
  }
  if (isBytes(value)) return searched(buffer, value, offset, step, forward);
  throw argTypeError('value', 'one of type number or string or an instance of Buffer or Uint8Array', value);
};

const swapped = (buffer, size) => {
  if (buffer.length % size !== 0) throw codedError(RangeError, 'ERR_INVALID_BUFFER_SIZE', `Buffer size must be a multiple of ${size * 8}-bits`);
  for (let at = 0; at < buffer.length; at += size) Uint8Array.prototype.subarray.call(buffer, at, at + size).reverse();
  return buffer;
};

const otherKeys = (buffer, options) => Reflect.ownKeys(buffer).filter((key) => (typeof key === 'symbol' || !/^\d+$/.test(key)) && (options.showHidden || Object.getOwnPropertyDescriptor(buffer, key).enumerable));

const shownExtras = (buffer, options, inspect) => {
  const keys = options && inspect ? otherKeys(buffer, options) : [];
  if (!keys.length) return '';
  const extras = Object.fromEntries(keys.map((key) => [key, buffer[key]]));
  return `${buffer.length ? ', ' : ''}${inspect(extras, { ...options, breakLength: Infinity, compact: true }).slice(2, -2)}`;
};

const METHODS = {
  copy(target, targetStart, sourceStart, sourceEnd) {
    if (!ArrayBuffer.isView(target)) throw argTypeError('target', BYTES, target);
    const to = wholeNumber(targetStart);
    if (to < 0) throw rangeError('targetStart', '>= 0', to);
    const from = wholeNumber(sourceStart);
    if (from < 0 || from > this.byteLength) throw rangeError('sourceStart', `>= 0 && <= ${this.byteLength}`, from);
    const end = sourceEnd === undefined ? this.byteLength : wholeNumber(sourceEnd);
    if (end < 0) throw rangeError('sourceEnd', '>= 0', end);
    return copied(this, target, to, from, end);
  },
  toString(encoding, start, end) {
    const from = start === undefined || start <= 0 ? 0 : wholeNumber(start);
    const to = end === undefined || end > this.length ? this.length : wholeNumber(end);
    if (from >= this.length || to <= from) return '';
    const name = encoding === undefined ? 'utf8' : encodingNamed(encoding);
    if (!name) throw unknownEncoding(encoding);
    return ENCODINGS[name].text(from === 0 && to === this.length ? this : new Uint8Array(this.buffer, this.byteOffset + from, to - from));
  },
  equals(otherBuffer) {
    if (!isBytes(otherBuffer)) throw argTypeError('otherBuffer', BYTES, otherBuffer);
    return this === otherBuffer || (this.length === otherBuffer.length && ordered(this, otherBuffer) === 0);
  },
  compare(target, targetStart, targetEnd, sourceStart, sourceEnd) {
    if (!isBytes(target)) throw argTypeError('target', BYTES, target);
    const targetFrom = targetStart === undefined ? 0 : integerArg(targetStart, 'targetStart', 0);
    const targetTo = targetEnd === undefined ? target.length : integerArg(targetEnd, 'targetEnd', 0, target.length);
    const sourceFrom = sourceStart === undefined ? 0 : integerArg(sourceStart, 'sourceStart', 0);
    const sourceTo = sourceEnd === undefined ? this.length : integerArg(sourceEnd, 'sourceEnd', 0, this.length);
    if (sourceFrom >= sourceTo) return targetFrom >= targetTo ? 0 : -1;
    if (targetFrom >= targetTo) return 1;
    return ordered(this.subarray(sourceFrom, sourceTo), Uint8Array.prototype.subarray.call(target, targetFrom, targetTo));
  },
  indexOf(value, byteOffset, encoding) {
    return placeIn(this, value, byteOffset, encoding, true);
  },
  lastIndexOf(value, byteOffset, encoding) {
    return placeIn(this, value, byteOffset, encoding, false);
  },
  includes(value, byteOffset, encoding) {
    return placeIn(this, value, byteOffset, encoding, true) !== -1;
  },
  fill(value, offset, end, encoding) {
    return filled(this, value, offset, end, encoding);
  },
  write(string, offset, length, encoding) {
    let start = 0;
    let room = this.length;
    let named = encoding;
    if (offset !== undefined && length === undefined && typeof offset === 'string') named = offset;
    else if (offset !== undefined) {
      start = integerArg(offset, 'offset', 0, this.length);
      room = this.length - start;
      if (typeof length === 'string') named = length;
      else if (length !== undefined) room = Math.min(room, integerArg(length, 'length', 0, this.length));
    }
    const name = named ? encodingNamed(named) : 'utf8';
    if (!name) throw unknownEncoding(named);
    if (typeof string !== 'string') throw codedError(TypeError, 'ERR_INVALID_ARG_TYPE', 'argument must be a string');
    return writtenInto(this, string, name, start, room);
  },
  toJSON() {
    return { type: 'Buffer', data: Array.from(this) };
  },
  subarray(start, end) {
    const from = boundary(start, this.length);
    const to = end === undefined ? this.length : boundary(end, this.length);
    return new FastBuffer(this.buffer, this.byteOffset + from, Math.max(0, to - from));
  },
  slice(start, end) {
    return this.subarray(start, end);
  },
  swap16() {
    return swapped(this, 2);
  },
  swap32() {
    return swapped(this, 4);
  },
  swap64() {
    return swapped(this, 8);
  },
  inspect(recurseTimes, options, inspect) {
    const rest = this.length - INSPECT_MAX_BYTES;
    const shown = Array.from(this.subarray(0, INSPECT_MAX_BYTES), (byte) => byte.toString(16).padStart(2, '0')).join(' ');
    const more = rest > 0 ? ` ... ${rest} more byte${rest > 1 ? 's' : ''}` : '';
    return `<${this.constructor?.name ?? 'Buffer'} ${shown}${more}${shownExtras(this, options, inspect)}>`;
  },
};
Object.assign(Buffer.prototype, METHODS);
Buffer.prototype[Symbol.for('nodejs.util.inspect.custom')] = METHODS.inspect;
Buffer.prototype.toLocaleString = METHODS.toString;
addNumbers(Buffer.prototype);

for (const [prefix, name] of Object.entries({ ascii: 'ascii', base64: 'base64', base64url: 'base64url', latin1: 'latin1', hex: 'hex', ucs2: 'utf16le', utf8: 'utf8' })) {
  Buffer.prototype[`${prefix}Slice`] = function (start = 0, end = this.length) {
    if (start < 0 || start > this.length || end < 0 || end > this.length) throw codedError(RangeError, 'ERR_OUT_OF_RANGE', 'Index out of range');
    return this.toString(name, start, end);
  };
  Buffer.prototype[`${prefix}Write`] = function (string, offset = 0, length = this.length - offset) {
    if (typeof string !== 'string') throw codedError(TypeError, 'ERR_INVALID_ARG_TYPE', 'argument must be a string');
    if (offset < 0 || offset > this.length) throw outsideBuffer('offset');
    if (length < 0 || length > this.length - offset) throw outsideBuffer('length');
    return writtenInto(this, string, name, offset, length);
  };
}
Object.defineProperty(Buffer.prototype, 'parent', { enumerable: true, get() {
  return this instanceof Buffer ? this.buffer : undefined;
} });
Object.defineProperty(Buffer.prototype, 'offset', { enumerable: true, get() {
  return this instanceof Buffer ? this.byteOffset : undefined;
} });

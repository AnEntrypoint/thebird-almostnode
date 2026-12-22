import { argTypeError, codedError, rangeError } from '../arg-errors.js';

const floatValue = new Float32Array(1);
const floatBytes = new Uint8Array(floatValue.buffer);
const doubleValue = new Float64Array(1);
const doubleBytes = new Uint8Array(doubleValue.buffer);
const WORD = 0x100000000;

const outside = (value, last, name = 'offset') => {
  if (typeof value !== 'number') return argTypeError(name, 'of type number', value);
  if (Math.floor(value) !== value) return rangeError(name, 'an integer', value);
  if (last < 0) return codedError(RangeError, 'ERR_BUFFER_OUT_OF_BOUNDS', 'Attempt to access memory outside buffer bounds');
  return rangeError(name, `>= ${name === 'offset' ? 0 : 1} and <= ${last}`, value);
};

const checkPlace = (buffer, offset, size) => {
  if (typeof offset !== 'number' || buffer[offset] === undefined || buffer[offset + size - 1] === undefined) throw outside(offset, buffer.length - size);
};

const checkSize = (size) => {
  if (typeof size !== 'number' || Math.floor(size) !== size || size < 1 || size > 6) throw outside(size, 6, 'byteLength');
};

const rangeText = (low, high, size) => {
  const mark = typeof low === 'bigint' ? 'n' : '';
  if (size <= 4) return `>= ${low}${mark} and <= ${high}${mark}`;
  const bits = size * 8;
  return low === 0 || low === 0n ? `>= 0${mark} and < 2${mark} ** ${bits}${mark}` : `>= -(2${mark} ** ${bits - 1}${mark}) and < 2${mark} ** ${bits - 1}${mark}`;
};

const checkValue = (value, low, high, size) => {
  if (value > high || value < low) throw rangeError('value', rangeText(low, high, size), value);
};

const readLE = (buffer, offset, size) => {
  let value = 0;
  for (let at = size - 1; at >= 0; at--) value = value * 256 + buffer[offset + at];
  return value;
};

const readBE = (buffer, offset, size) => {
  let value = 0;
  for (let at = 0; at < size; at++) value = value * 256 + buffer[offset + at];
  return value;
};

const writeLE = (buffer, value, offset, size) => {
  let rest = Math.trunc(value) || 0;
  for (let at = 0; at < size; at++) {
    buffer[offset + at] = rest;
    rest = Math.floor(rest / 256);
  }
  return offset + size;
};

const writeBE = (buffer, value, offset, size) => {
  let rest = Math.trunc(value) || 0;
  for (let at = size - 1; at >= 0; at--) {
    buffer[offset + at] = rest;
    rest = Math.floor(rest / 256);
  }
  return offset + size;
};

const signed = (value, size) => (value >= 2 ** (size * 8 - 1) ? value - 2 ** (size * 8) : value);

const HIGHEST = { signed: [0, 1, 2, 3, 4, 5, 6].map((size) => 2 ** (size * 8 - 1) - 1), unsigned: [0, 1, 2, 3, 4, 5, 6].map((size) => 2 ** (size * 8) - 1) };

const writeInteger = (write, isSigned) => (buffer, value, offset, size) => {
  const number = +value;
  const high = (isSigned ? HIGHEST.signed : HIGHEST.unsigned)[size];
  if (typeof offset !== 'number' && size === 1) throw outside(offset, 0);
  checkValue(number, isSigned ? -high - 1 : 0, high, size);
  checkPlace(buffer, offset, size);
  return write(buffer, number, offset, size);
};

const writeUnsignedLE = writeInteger(writeLE, false);
const writeUnsignedBE = writeInteger(writeBE, false);
const writeSignedLE = writeInteger(writeLE, true);
const writeSignedBE = writeInteger(writeBE, true);

const writeBig = (first, second, low, high) => (buffer, value, offset) => {
  checkValue(value, low, high, 8);
  checkPlace(buffer, offset, 8);
  const word = BigInt.asUintN(64, value);
  const words = [Number(word & 0xffffffffn), Number(word >> 32n)];
  const write = first === 0 ? writeLE : writeBE;
  write(buffer, words[first], offset, 4);
  write(buffer, words[second], offset + 4, 4);
  return offset + 8;
};

const writeBigUnsignedLE = writeBig(0, 1, 0n, 2n ** 64n - 1n);
const writeBigUnsignedBE = writeBig(1, 0, 0n, 2n ** 64n - 1n);
const writeBigSignedLE = writeBig(0, 1, -(2n ** 63n), 2n ** 63n - 1n);
const writeBigSignedBE = writeBig(1, 0, -(2n ** 63n), 2n ** 63n - 1n);

const bigOf = (high, low) => (BigInt(high >>> 0) << 32n) | BigInt(low >>> 0);

const readReal = (value, bytes, backwards) => (buffer, offset) => {
  const size = bytes.length;
  checkPlace(buffer, offset, size);
  for (let at = 0; at < size; at++) bytes[backwards ? size - 1 - at : at] = buffer[offset + at];
  return value[0];
};

const writeReal = (value, bytes, backwards) => (buffer, number, offset) => {
  const size = bytes.length;
  value[0] = +number;
  checkPlace(buffer, offset, size);
  for (let at = 0; at < size; at++) buffer[offset + at] = bytes[backwards ? size - 1 - at : at];
  return offset + size;
};

const readFloat = { LE: readReal(floatValue, floatBytes, false), BE: readReal(floatValue, floatBytes, true) };
const readDouble = { LE: readReal(doubleValue, doubleBytes, false), BE: readReal(doubleValue, doubleBytes, true) };
const writeFloat = { LE: writeReal(floatValue, floatBytes, false), BE: writeReal(floatValue, floatBytes, true) };
const writeDouble = { LE: writeReal(doubleValue, doubleBytes, false), BE: writeReal(doubleValue, doubleBytes, true) };

const ofSize = (buffer, offset, size) => {
  if (offset === undefined) throw argTypeError('offset', 'of type number', offset);
  checkSize(size);
  checkPlace(buffer, offset, size);
};

const writeSize = (offset, size) => {
  if (offset === undefined) throw argTypeError('offset', 'of type number', offset);
  checkSize(size);
};

const NUMBERS = {
  readUInt8(offset = 0) {
    checkPlace(this, offset, 1);
    return this[offset];
  },
  readUInt16LE(offset = 0) {
    checkPlace(this, offset, 2);
    return this[offset] | (this[offset + 1] << 8);
  },
  readUInt16BE(offset = 0) {
    checkPlace(this, offset, 2);
    return (this[offset] << 8) | this[offset + 1];
  },
  readUInt32LE(offset = 0) {
    checkPlace(this, offset, 4);
    return (this[offset] | (this[offset + 1] << 8) | (this[offset + 2] << 16) | (this[offset + 3] << 24)) >>> 0;
  },
  readUInt32BE(offset = 0) {
    checkPlace(this, offset, 4);
    return ((this[offset] << 24) | (this[offset + 1] << 16) | (this[offset + 2] << 8) | this[offset + 3]) >>> 0;
  },
  readUIntLE(offset, byteLength) {
    ofSize(this, offset, byteLength);
    return readLE(this, offset, byteLength);
  },
  readUIntBE(offset, byteLength) {
    ofSize(this, offset, byteLength);
    return readBE(this, offset, byteLength);
  },
  readInt8(offset = 0) {
    checkPlace(this, offset, 1);
    return (this[offset] << 24) >> 24;
  },
  readInt16LE(offset = 0) {
    checkPlace(this, offset, 2);
    return ((this[offset] | (this[offset + 1] << 8)) << 16) >> 16;
  },
  readInt16BE(offset = 0) {
    checkPlace(this, offset, 2);
    return (((this[offset] << 8) | this[offset + 1]) << 16) >> 16;
  },
  readInt32LE(offset = 0) {
    checkPlace(this, offset, 4);
    return this[offset] | (this[offset + 1] << 8) | (this[offset + 2] << 16) | (this[offset + 3] << 24);
  },
  readInt32BE(offset = 0) {
    checkPlace(this, offset, 4);
    return (this[offset] << 24) | (this[offset + 1] << 16) | (this[offset + 2] << 8) | this[offset + 3];
  },
  readIntLE(offset, byteLength) {
    ofSize(this, offset, byteLength);
    return signed(readLE(this, offset, byteLength), byteLength);
  },
  readIntBE(offset, byteLength) {
    ofSize(this, offset, byteLength);
    return signed(readBE(this, offset, byteLength), byteLength);
  },
  readBigUInt64LE(offset = 0) {
    checkPlace(this, offset, 8);
    return bigOf(readLE(this, offset + 4, 4), readLE(this, offset, 4));
  },
  readBigUInt64BE(offset = 0) {
    checkPlace(this, offset, 8);
    return bigOf(readBE(this, offset, 4), readBE(this, offset + 4, 4));
  },
  readBigInt64LE(offset = 0) {
    checkPlace(this, offset, 8);
    return BigInt.asIntN(64, bigOf(readLE(this, offset + 4, 4), readLE(this, offset, 4)));
  },
  readBigInt64BE(offset = 0) {
    checkPlace(this, offset, 8);
    return BigInt.asIntN(64, bigOf(readBE(this, offset, 4), readBE(this, offset + 4, 4)));
  },
  readFloatLE(offset = 0) {
    return readFloat.LE(this, offset);
  },
  readFloatBE(offset = 0) {
    return readFloat.BE(this, offset);
  },
  readDoubleLE(offset = 0) {
    return readDouble.LE(this, offset);
  },
  readDoubleBE(offset = 0) {
    return readDouble.BE(this, offset);
  },
  writeUInt8(value, offset = 0) {
    return writeUnsignedLE(this, value, offset, 1);
  },
  writeUInt16LE(value, offset = 0) {
    return writeUnsignedLE(this, value, offset, 2);
  },
  writeUInt16BE(value, offset = 0) {
    return writeUnsignedBE(this, value, offset, 2);
  },
  writeUInt32LE(value, offset = 0) {
    return writeUnsignedLE(this, value, offset, 4);
  },
  writeUInt32BE(value, offset = 0) {
    return writeUnsignedBE(this, value, offset, 4);
  },
  writeUIntLE(value, offset, byteLength) {
    writeSize(offset, byteLength);
    return writeUnsignedLE(this, value, offset, byteLength);
  },
  writeUIntBE(value, offset, byteLength) {
    writeSize(offset, byteLength);
    return writeUnsignedBE(this, value, offset, byteLength);
  },
  writeInt8(value, offset = 0) {
    return writeSignedLE(this, value, offset, 1);
  },
  writeInt16LE(value, offset = 0) {
    return writeSignedLE(this, value, offset, 2);
  },
  writeInt16BE(value, offset = 0) {
    return writeSignedBE(this, value, offset, 2);
  },
  writeInt32LE(value, offset = 0) {
    return writeSignedLE(this, value, offset, 4);
  },
  writeInt32BE(value, offset = 0) {
    return writeSignedBE(this, value, offset, 4);
  },
  writeIntLE(value, offset, byteLength) {
    writeSize(offset, byteLength);
    return writeSignedLE(this, value, offset, byteLength);
  },
  writeIntBE(value, offset, byteLength) {
    writeSize(offset, byteLength);
    return writeSignedBE(this, value, offset, byteLength);
  },
  writeBigUInt64LE(value, offset = 0) {
    return writeBigUnsignedLE(this, value, offset);
  },
  writeBigUInt64BE(value, offset = 0) {
    return writeBigUnsignedBE(this, value, offset);
  },
  writeBigInt64LE(value, offset = 0) {
    return writeBigSignedLE(this, value, offset);
  },
  writeBigInt64BE(value, offset = 0) {
    return writeBigSignedBE(this, value, offset);
  },
  writeFloatLE(value, offset = 0) {
    return writeFloat.LE(this, value, offset);
  },
  writeFloatBE(value, offset = 0) {
    return writeFloat.BE(this, value, offset);
  },
  writeDoubleLE(value, offset = 0) {
    return writeDouble.LE(this, value, offset);
  },
  writeDoubleBE(value, offset = 0) {
    return writeDouble.BE(this, value, offset);
  },
};

export const addNumbers = (prototype) => {
  for (const [name, method] of Object.entries(NUMBERS)) {
    prototype[name] = method;
    if (name.includes('UInt')) prototype[name.replace('UInt', 'Uint')] = method;
  }
};

import { readableStream } from "../../vendor/engine-deps/deps.js";
import { uint8ToBase64, uint8ToHex, uint8ToBinaryString } from "../utils/binary-encoding.js";
const _encoder = new TextEncoder();
const _decoder = new TextDecoder("utf-8", { ignoreBOM: true });
class BufferPolyfill extends Uint8Array {
  [Symbol.for("nodejs.util.inspect.custom")]() {
    const remaining = this.length - 50;
    const shown = [...this.subarray(0, 50)].map((byte) => byte.toString(16).padStart(2, "0")).join(" ");
    return `<Buffer ${shown}${remaining > 0 ? ` ... ${remaining} more byte${remaining > 1 ? "s" : ""}` : ""}>`;
  }

  static BYTES_PER_ELEMENT = 1;
  static from(value, encodingOrMapfn, thisArg) {
    if (typeof encodingOrMapfn === "function") {
      const arrayLike = value;
      const mapped = Array.from(arrayLike, encodingOrMapfn, thisArg);
      return new BufferPolyfill(mapped);
    }
    const data = value;
    const encoding = encodingOrMapfn;
    if (Array.isArray(data)) {
      return new BufferPolyfill(data);
    }
    if (typeof data === "string") {
      const enc = (encoding || "utf8").toLowerCase();
      if (enc === "base64" || enc === "base64url") {
        let base64 = data;
        if (enc === "base64url") {
          base64 = data.replace(/-/g, "+").replace(/_/g, "/");
          while (base64.length % 4 !== 0) {
            base64 += "=";
          }
        }
        const binary = atob(base64);
        const bytes2 = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes2[i] = binary.charCodeAt(i);
        }
        return new BufferPolyfill(bytes2);
      }
      if (enc === "hex") {
        const bytes2 = new Uint8Array(data.length / 2);
        for (let i = 0; i < data.length; i += 2) {
          bytes2[i / 2] = parseInt(data.slice(i, i + 2), 16);
        }
        return new BufferPolyfill(bytes2);
      }
      if (enc === "latin1" || enc === "binary") {
        const bytes2 = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i++) {
          bytes2[i] = data.charCodeAt(i) & 255;
        }
        return new BufferPolyfill(bytes2);
      }
      const bytes = _encoder.encode(data);
      return new BufferPolyfill(bytes);
    }
    if (data instanceof ArrayBuffer) {
      return new BufferPolyfill(data);
    }
    return new BufferPolyfill(data);
  }
  static alloc(size, fill) {
    const buffer = new BufferPolyfill(size);
    if (fill !== void 0) {
      buffer.fill(fill);
    }
    return buffer;
  }
  static allocUnsafe(size) {
    return new BufferPolyfill(size);
  }
  static allocUnsafeSlow(size) {
    return new BufferPolyfill(size);
  }
  static concat(buffers) {
    const totalLength = buffers.reduce((sum, buf) => sum + buf.length, 0);
    const result = new BufferPolyfill(totalLength);
    let offset = 0;
    for (const buf of buffers) {
      result.set(buf, offset);
      offset += buf.length;
    }
    return result;
  }
  static isBuffer(obj) {
    return obj instanceof BufferPolyfill || obj instanceof Uint8Array;
  }
  static isEncoding(encoding) {
    return ["utf8", "utf-8", "ascii", "latin1", "binary", "base64", "base64url", "hex"].includes(encoding.toLowerCase());
  }
  static byteLength(string, encoding) {
    const enc = (encoding || "utf8").toLowerCase();
    if (enc === "base64" || enc === "base64url") {
      const base64 = string.replace(/[=]/g, "");
      return Math.floor(base64.length * 3 / 4);
    }
    if (enc === "hex") {
      return string.length / 2;
    }
    return _encoder.encode(string).length;
  }
  toString(encoding = "utf8") {
    const enc = (encoding || "utf8").toLowerCase();
    if (enc === "base64") {
      return uint8ToBase64(this);
    }
    if (enc === "base64url") {
      return uint8ToBase64(this).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
    }
    if (enc === "hex") {
      return uint8ToHex(this);
    }
    if (enc === "latin1" || enc === "binary") {
      return uint8ToBinaryString(this);
    }
    return _decoder.decode(this);
  }
  slice(start, end) {
    return new BufferPolyfill(super.slice(start, end));
  }
  subarray(start, end) {
    return new BufferPolyfill(super.subarray(start, end));
  }
  write(string, offset, length, encoding) {
    if (typeof offset === "string") {
      encoding = offset;
      offset = 0;
      length = void 0;
    } else if (typeof length === "string") {
      encoding = length;
      length = void 0;
    }
    const start = offset === void 0 ? 0 : offset >>> 0;
    const room = Math.max(0, this.length - start);
    const bytes = BufferPolyfill.from(string, encoding || "utf8");
    const count = Math.min(bytes.length, room, length === void 0 ? room : length >>> 0);
    this.set(bytes.subarray(0, count), start);
    return count;
  }
  indexOf(value, byteOffset = 0, encoding) {
    if (typeof byteOffset === "string") {
      encoding = byteOffset;
      byteOffset = 0;
    }
    const from = byteOffset < 0 ? Math.max(0, this.length + byteOffset) : byteOffset;
    if (typeof value === "number") return super.indexOf(value & 255, from);
    const needle = typeof value === "string" ? BufferPolyfill.from(value, encoding || "utf8") : value;
    if (needle.length === 0) return Math.min(from, this.length);
    outer: for (let at = from; at <= this.length - needle.length; at++) {
      for (let i = 0; i < needle.length; i++) if (this[at + i] !== needle[i]) continue outer;
      return at;
    }
    return -1;
  }
  includes(value, byteOffset, encoding) {
    return this.indexOf(value, byteOffset, encoding) !== -1;
  }
  fill(value, offset, end, encoding) {
    if (typeof offset === "string") {
      encoding = offset;
      offset = 0;
      end = this.length;
    } else if (typeof end === "string") {
      encoding = end;
      end = this.length;
    }
    if (typeof value !== "string") return super.fill(typeof value === "number" ? value & 255 : value, offset, end);
    const pattern = BufferPolyfill.from(value, encoding || "utf8");
    const start = offset ?? 0;
    const stop = end ?? this.length;
    if (pattern.length === 0) return super.fill(0, start, stop);
    for (let at = start; at < stop; at++) this[at] = pattern[(at - start) % pattern.length];
    return this;
  }
  copy(target, targetStart, sourceStart, sourceEnd) {
    const src = this.subarray(sourceStart || 0, sourceEnd);
    target.set(src, targetStart || 0);
    return src.length;
  }
  compare(otherBuffer) {
    const len = Math.min(this.length, otherBuffer.length);
    for (let i = 0; i < len; i++) {
      if (this[i] < otherBuffer[i]) return -1;
      if (this[i] > otherBuffer[i]) return 1;
    }
    if (this.length < otherBuffer.length) return -1;
    if (this.length > otherBuffer.length) return 1;
    return 0;
  }
  equals(otherBuffer) {
    return this.compare(otherBuffer) === 0;
  }
  toJSON() {
    return {
      type: "Buffer",
      data: Array.from(this)
    };
  }

  hasOwnProperty(prop) {
    return Object.prototype.hasOwnProperty.call(this, prop);
  }
  readUInt8(offset) {
    return this[offset];
  }
  readUInt16BE(offset) {
    return this[offset] << 8 | this[offset + 1];
  }
  readUInt16LE(offset) {
    return this[offset] | this[offset + 1] << 8;
  }
  readUInt32BE(offset) {
    return this[offset] << 24 | this[offset + 1] << 16 | this[offset + 2] << 8 | this[offset + 3];
  }
  readUInt32LE(offset) {
    return this[offset] | this[offset + 1] << 8 | this[offset + 2] << 16 | this[offset + 3] << 24;
  }
  writeUInt8(value, offset) {
    this[offset] = value & 255;
    return offset + 1;
  }
  writeUInt16BE(value, offset) {
    this[offset] = value >> 8 & 255;
    this[offset + 1] = value & 255;
    return offset + 2;
  }
  writeUInt16LE(value, offset) {
    this[offset] = value & 255;
    this[offset + 1] = value >> 8 & 255;
    return offset + 2;
  }
  writeUInt32BE(value, offset) {
    this[offset] = value >> 24 & 255;
    this[offset + 1] = value >> 16 & 255;
    this[offset + 2] = value >> 8 & 255;
    this[offset + 3] = value & 255;
    return offset + 4;
  }
  writeUInt32LE(value, offset) {
    this[offset] = value & 255;
    this[offset + 1] = value >> 8 & 255;
    this[offset + 2] = value >> 16 & 255;
    this[offset + 3] = value >> 24 & 255;
    return offset + 4;
  }

  readUint8(offset) {
    return this.readUInt8(offset);
  }
  readUint16BE(offset) {
    return this.readUInt16BE(offset);
  }
  readUint16LE(offset) {
    return this.readUInt16LE(offset);
  }
  readUint32BE(offset) {
    return this.readUInt32BE(offset);
  }
  readUint32LE(offset) {
    return this.readUInt32LE(offset);
  }
  writeUint8(value, offset) {
    return this.writeUInt8(value, offset);
  }
  writeUint16BE(value, offset) {
    return this.writeUInt16BE(value, offset);
  }
  writeUint16LE(value, offset) {
    return this.writeUInt16LE(value, offset);
  }
  writeUint32BE(value, offset) {
    return this.writeUInt32BE(value, offset);
  }
  writeUint32LE(value, offset) {
    return this.writeUInt32LE(value, offset);
  }

  readInt8(offset) {
    const val = this[offset];
    return val & 128 ? val - 256 : val;
  }
  readInt16BE(offset) {
    const val = this.readUInt16BE(offset);
    return val & 32768 ? val - 65536 : val;
  }
  readInt16LE(offset) {
    const val = this.readUInt16LE(offset);
    return val & 32768 ? val - 65536 : val;
  }
  readInt32BE(offset) {
    const val = this.readUInt32BE(offset);
    return val | 0;
  }
  readInt32LE(offset) {
    const val = this.readUInt32LE(offset);
    return val | 0;
  }
  writeInt8(value, offset) {
    this[offset] = value & 255;
    return offset + 1;
  }
  writeInt16BE(value, offset) {
    return this.writeUInt16BE(value & 65535, offset);
  }
  writeInt16LE(value, offset) {
    return this.writeUInt16LE(value & 65535, offset);
  }
  writeInt32BE(value, offset) {
    return this.writeUInt32BE(value >>> 0, offset);
  }
  writeInt32LE(value, offset) {
    return this.writeUInt32LE(value >>> 0, offset);
  }

  readBigUInt64LE(offset) {
    const lo = BigInt(this[offset] | this[offset + 1] << 8 | this[offset + 2] << 16 | this[offset + 3] << 24) & 0xffffffffn;
    const hi = BigInt(this[offset + 4] | this[offset + 5] << 8 | this[offset + 6] << 16 | this[offset + 7] << 24) & 0xffffffffn;
    return lo | hi << 32n;
  }
  readBigUInt64BE(offset) {
    const hi = BigInt(this[offset] << 24 | this[offset + 1] << 16 | this[offset + 2] << 8 | this[offset + 3]) & 0xffffffffn;
    const lo = BigInt(this[offset + 4] << 24 | this[offset + 5] << 16 | this[offset + 6] << 8 | this[offset + 7]) & 0xffffffffn;
    return lo | hi << 32n;
  }
  readBigInt64LE(offset) {
    const val = this.readBigUInt64LE(offset);
    if (val >= 0x8000000000000000n) {
      return val - 0x10000000000000000n;
    }
    return val;
  }
  readBigInt64BE(offset) {
    const val = this.readBigUInt64BE(offset);
    if (val >= 0x8000000000000000n) {
      return val - 0x10000000000000000n;
    }
    return val;
  }
  writeBigUInt64LE(value, offset) {
    const lo = value & 0xffffffffn;
    const hi = value >> 32n & 0xffffffffn;
    this[offset] = Number(lo & 0xffn);
    this[offset + 1] = Number(lo >> 8n & 0xffn);
    this[offset + 2] = Number(lo >> 16n & 0xffn);
    this[offset + 3] = Number(lo >> 24n & 0xffn);
    this[offset + 4] = Number(hi & 0xffn);
    this[offset + 5] = Number(hi >> 8n & 0xffn);
    this[offset + 6] = Number(hi >> 16n & 0xffn);
    this[offset + 7] = Number(hi >> 24n & 0xffn);
    return offset + 8;
  }
  writeBigUInt64BE(value, offset) {
    const lo = value & 0xffffffffn;
    const hi = value >> 32n & 0xffffffffn;
    this[offset] = Number(hi >> 24n & 0xffn);
    this[offset + 1] = Number(hi >> 16n & 0xffn);
    this[offset + 2] = Number(hi >> 8n & 0xffn);
    this[offset + 3] = Number(hi & 0xffn);
    this[offset + 4] = Number(lo >> 24n & 0xffn);
    this[offset + 5] = Number(lo >> 16n & 0xffn);
    this[offset + 6] = Number(lo >> 8n & 0xffn);
    this[offset + 7] = Number(lo & 0xffn);
    return offset + 8;
  }
  writeBigInt64LE(value, offset) {
    const unsigned = value < 0n ? value + 0x10000000000000000n : value;
    return this.writeBigUInt64LE(unsigned, offset);
  }
  writeBigInt64BE(value, offset) {
    const unsigned = value < 0n ? value + 0x10000000000000000n : value;
    return this.writeBigUInt64BE(unsigned, offset);
  }

  readBigUint64LE(offset) {
    return this.readBigUInt64LE(offset);
  }
  readBigUint64BE(offset) {
    return this.readBigUInt64BE(offset);
  }
  writeBigUint64LE(value, offset) {
    return this.writeBigUInt64LE(value, offset);
  }
  writeBigUint64BE(value, offset) {
    return this.writeBigUInt64BE(value, offset);
  }

  readFloatLE(offset) {
    const view = new DataView(this.buffer, this.byteOffset + offset, 4);
    return view.getFloat32(0, true);
  }
  readFloatBE(offset) {
    const view = new DataView(this.buffer, this.byteOffset + offset, 4);
    return view.getFloat32(0, false);
  }
  readDoubleLE(offset) {
    const view = new DataView(this.buffer, this.byteOffset + offset, 8);
    return view.getFloat64(0, true);
  }
  readDoubleBE(offset) {
    const view = new DataView(this.buffer, this.byteOffset + offset, 8);
    return view.getFloat64(0, false);
  }
  writeFloatLE(value, offset) {
    const view = new DataView(this.buffer, this.byteOffset + offset, 4);
    view.setFloat32(0, value, true);
    return offset + 4;
  }
  writeFloatBE(value, offset) {
    const view = new DataView(this.buffer, this.byteOffset + offset, 4);
    view.setFloat32(0, value, false);
    return offset + 4;
  }
  writeDoubleLE(value, offset) {
    const view = new DataView(this.buffer, this.byteOffset + offset, 8);
    view.setFloat64(0, value, true);
    return offset + 8;
  }
  writeDoubleBE(value, offset) {
    const view = new DataView(this.buffer, this.byteOffset + offset, 8);
    view.setFloat64(0, value, false);
    return offset + 8;
  }

  readUIntLE(offset, byteLength) {
    let val = 0;
    let mul = 1;
    for (let i = 0; i < byteLength; i++) {
      val += this[offset + i] * mul;
      mul *= 256;
    }
    return val;
  }
  readUintLE(offset, byteLength) {
    return this.readUIntLE(offset, byteLength);
  }
  readUIntBE(offset, byteLength) {
    let val = 0;
    let mul = 1;
    for (let i = byteLength - 1; i >= 0; i--) {
      val += this[offset + i] * mul;
      mul *= 256;
    }
    return val;
  }
  readUintBE(offset, byteLength) {
    return this.readUIntBE(offset, byteLength);
  }
  readIntLE(offset, byteLength) {
    let val = this.readUIntLE(offset, byteLength);
    const limit = Math.pow(2, byteLength * 8 - 1);
    if (val >= limit) {
      val -= Math.pow(2, byteLength * 8);
    }
    return val;
  }
  readIntBE(offset, byteLength) {
    let val = this.readUIntBE(offset, byteLength);
    const limit = Math.pow(2, byteLength * 8 - 1);
    if (val >= limit) {
      val -= Math.pow(2, byteLength * 8);
    }
    return val;
  }
  writeUIntLE(value, offset, byteLength) {
    let val = value;
    for (let i = 0; i < byteLength; i++) {
      this[offset + i] = val & 255;
      val = Math.floor(val / 256);
    }
    return offset + byteLength;
  }
  writeUintLE(value, offset, byteLength) {
    return this.writeUIntLE(value, offset, byteLength);
  }
  writeUIntBE(value, offset, byteLength) {
    let val = value;
    for (let i = byteLength - 1; i >= 0; i--) {
      this[offset + i] = val & 255;
      val = Math.floor(val / 256);
    }
    return offset + byteLength;
  }
  writeUintBE(value, offset, byteLength) {
    return this.writeUIntBE(value, offset, byteLength);
  }
  writeIntLE(value, offset, byteLength) {
    let val = value;
    if (val < 0) {
      val += Math.pow(2, byteLength * 8);
    }
    return this.writeUIntLE(val, offset, byteLength);
  }
  writeIntBE(value, offset, byteLength) {
    let val = value;
    if (val < 0) {
      val += Math.pow(2, byteLength * 8);
    }
    return this.writeUIntBE(val, offset, byteLength);
  }

  swap16() {
    const len = this.length;
    if (len % 2 !== 0) {
      throw new RangeError("Buffer size must be a multiple of 16-bits");
    }
    for (let i = 0; i < len; i += 2) {
      const a = this[i];
      this[i] = this[i + 1];
      this[i + 1] = a;
    }
    return this;
  }
  swap32() {
    const len = this.length;
    if (len % 4 !== 0) {
      throw new RangeError("Buffer size must be a multiple of 32-bits");
    }
    for (let i = 0; i < len; i += 4) {
      const a = this[i];
      const b = this[i + 1];
      this[i] = this[i + 3];
      this[i + 1] = this[i + 2];
      this[i + 2] = b;
      this[i + 3] = a;
    }
    return this;
  }
  swap64() {
    const len = this.length;
    if (len % 8 !== 0) {
      throw new RangeError("Buffer size must be a multiple of 64-bits");
    }
    for (let i = 0; i < len; i += 8) {
      const a = this[i];
      const b = this[i + 1];
      const c = this[i + 2];
      const d = this[i + 3];
      this[i] = this[i + 7];
      this[i + 1] = this[i + 6];
      this[i + 2] = this[i + 5];
      this[i + 3] = this[i + 4];
      this[i + 4] = d;
      this[i + 5] = c;
      this[i + 6] = b;
      this[i + 7] = a;
    }
    return this;
  }
}
if (typeof globalThis.Buffer === "undefined") {
  globalThis.Buffer = BufferPolyfill;
}
for (const key of Object.getOwnPropertyNames(BufferPolyfill)) {
  if (["length", "name", "prototype"].includes(key)) continue;
  const descriptor = Object.getOwnPropertyDescriptor(BufferPolyfill, key);
  if (descriptor.configurable) Object.defineProperty(BufferPolyfill, key, { ...descriptor, enumerable: true });
}
const StreamW = readableStream.Stream;
const ReadableW = readableStream.Readable;
const WritableW = readableStream.Writable;
const DuplexW = readableStream.Duplex;
const TransformW = readableStream.Transform;
const PassThroughW = readableStream.PassThrough;
const pipeline = readableStream.pipeline;
const finished = readableStream.finished;
const promises = readableStream.promises;
const getDefaultHighWaterMark = (objectMode) => objectMode ? 16 : 65536;
const setDefaultHighWaterMark = () => {
};
Object.assign(StreamW, { getDefaultHighWaterMark, setDefaultHighWaterMark, Readable: ReadableW, Writable: WritableW, Duplex: DuplexW, Transform: TransformW, PassThrough: PassThroughW, Stream: StreamW, pipeline, finished, addAbortSignal: readableStream.addAbortSignal, compose: readableStream.compose, destroy: readableStream.destroy, isReadable: readableStream.isReadable, isDisturbed: readableStream.isDisturbed, isErrored: readableStream.isErrored });
var stdin_default = StreamW;
export { BufferPolyfill as Buffer, DuplexW as Duplex, ReadableW as Readable, WritableW as Writable, stdin_default as default };

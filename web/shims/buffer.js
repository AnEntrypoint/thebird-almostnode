const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { ignoreBOM: true });

function bytesOf(value, encoding) {
  if (typeof value === 'string') {
    if (encoding === 'hex') return Uint8Array.from(value.match(/../g) ?? [], (h) => parseInt(h, 16));
    if (encoding === 'base64') return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
    if (encoding === 'latin1' || encoding === 'binary' || encoding === 'ascii') return Uint8Array.from(value, (c) => c.charCodeAt(0) & 0xff);
    return utf8Encoder.encode(value);
  }
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return Uint8Array.from(value);
}

const charsOf = (bytes) => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return text;
};

export class Buffer extends Uint8Array {
  [Symbol.for('nodejs.util.inspect.custom')]() {
    const remaining = this.length - 50;
    const shown = [...this.subarray(0, 50)].map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
    return `<Buffer ${shown}${remaining > 0 ? ` ... ${remaining} more byte${remaining > 1 ? 's' : ''}` : ''}>`;
  }

  static from(value, encodingOrOffset, length) {
    const bytes = bytesOf(value, typeof encodingOrOffset === 'string' ? encodingOrOffset : undefined);
    return new Buffer(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice();
  }

  static alloc(size, fill = 0) {
    const out = new Buffer(size);
    out.fill(fill);
    return out;
  }

  static allocUnsafe(size) {
    return Buffer.alloc(size);
  }

  static concat(list, total) {
    const size = total ?? list.reduce((sum, item) => sum + item.byteLength, 0);
    const out = new Buffer(size);
    let offset = 0;
    for (const item of list) {
      out.set(item.subarray(0, Math.min(item.byteLength, size - offset)), offset);
      offset += item.byteLength;
    }
    return out;
  }

  static byteLength(value, encoding) {
    return bytesOf(value, encoding).byteLength;
  }

  static isBuffer(value) {
    return value instanceof Buffer;
  }

  toString(encoding = 'utf8', start = 0, end = this.length) {
    const view = this.subarray(start, end);
    if (encoding === 'hex') return Array.from(view, (b) => b.toString(16).padStart(2, '0')).join('');
    if (encoding === 'base64') return btoa(charsOf(view));
    if (encoding === 'latin1' || encoding === 'binary' || encoding === 'ascii') return charsOf(view);
    return utf8Decoder.decode(view);
  }

  copy(target, targetStart = 0, sourceStart = 0, sourceEnd = this.length) {
    const slice = this.subarray(sourceStart, sourceEnd);
    target.set(slice.subarray(0, Math.max(0, target.length - targetStart)), targetStart);
    return slice.length;
  }

  readUInt32LE(offset = 0) {
    return new DataView(this.buffer, this.byteOffset).getUint32(offset, true);
  }

  writeUInt32LE(value, offset = 0) {
    new DataView(this.buffer, this.byteOffset).setUint32(offset, value >>> 0, true);
    return offset + 4;
  }

  write(string, offset = 0, length, encoding = 'utf8') {
    if (typeof offset === 'string') {
      encoding = offset;
      offset = 0;
      length = undefined;
    } else if (typeof length === 'string') {
      encoding = length;
      length = undefined;
    }
    const room = Math.max(0, this.byteLength - offset);
    const bytes = bytesOf(string, encoding);
    const count = Math.min(bytes.byteLength, room, length ?? room);
    this.set(bytes.subarray(0, count), offset);
    return count;
  }

  indexOf(value, byteOffset = 0, encoding = 'utf8') {
    if (typeof byteOffset === 'string') {
      encoding = byteOffset;
      byteOffset = 0;
    }
    const from = byteOffset < 0 ? Math.max(0, this.length + byteOffset) : byteOffset;
    if (typeof value === 'number') return super.indexOf(value & 0xff, from);
    const needle = typeof value === 'string' ? bytesOf(value, encoding) : value;
    if (needle.length === 0) return Math.min(from, this.length);
    search: for (let at = from; at <= this.length - needle.length; at++) {
      for (let i = 0; i < needle.length; i++) if (this[at + i] !== needle[i]) continue search;
      return at;
    }
    return -1;
  }

  includes(value, byteOffset, encoding) {
    return this.indexOf(value, byteOffset, encoding) !== -1;
  }

  fill(value, offset = 0, end = this.length, encoding = 'utf8') {
    if (typeof offset === 'string') {
      encoding = offset;
      offset = 0;
      end = this.length;
    } else if (typeof end === 'string') {
      encoding = end;
      end = this.length;
    }
    if (typeof value !== 'string') return super.fill(typeof value === 'number' ? value & 0xff : value, offset, end);
    const pattern = bytesOf(value, encoding);
    if (pattern.length === 0) return super.fill(0, offset, end);
    for (let at = offset; at < end; at++) this[at] = pattern[(at - offset) % pattern.length];
    return this;
  }

  view() {
    return new DataView(this.buffer, this.byteOffset, this.byteLength);
  }

  readUInt8(offset = 0) {
    return this.view().getUint8(offset);
  }

  writeUInt8(value, offset = 0) {
    this.view().setUint8(offset, value);
    return offset + 1;
  }

  readUInt16BE(offset = 0) {
    return this.view().getUint16(offset, false);
  }

  readUInt16LE(offset = 0) {
    return this.view().getUint16(offset, true);
  }

  writeUInt16BE(value, offset = 0) {
    this.view().setUint16(offset, value, false);
    return offset + 2;
  }

  writeUInt16LE(value, offset = 0) {
    this.view().setUint16(offset, value, true);
    return offset + 2;
  }

  readUInt32BE(offset = 0) {
    return this.view().getUint32(offset, false);
  }

  writeUInt32BE(value, offset = 0) {
    this.view().setUint32(offset, value >>> 0, false);
    return offset + 4;
  }

  readInt32BE(offset = 0) {
    return this.view().getInt32(offset, false);
  }

  writeInt32BE(value, offset = 0) {
    this.view().setInt32(offset, value, false);
    return offset + 4;
  }

  readInt32LE(offset = 0) {
    return this.view().getInt32(offset, true);
  }

  writeInt32LE(value, offset = 0) {
    this.view().setInt32(offset, value, true);
    return offset + 4;
  }

  static compare(a, b) {
    const length = Math.min(a.byteLength, b.byteLength);
    for (let i = 0; i < length; i++) {
      if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return a.byteLength === b.byteLength ? 0 : a.byteLength < b.byteLength ? -1 : 1;
  }

  readDoubleLE(offset = 0) {
    return new DataView(this.buffer, this.byteOffset).getFloat64(offset, true);
  }

  writeDoubleLE(value, offset = 0) {
    new DataView(this.buffer, this.byteOffset).setFloat64(offset, value, true);
    return offset + 8;
  }

  equals(other) {
    return this.length === other.length && this.every((b, i) => b === other[i]);
  }
}

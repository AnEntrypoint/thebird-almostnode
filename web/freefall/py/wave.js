import { EOFError, Exception, ValueError, cls, takeKw, tup } from './core.js';
import { openFile } from './os.js';

const WaveError = cls(class Error extends Exception {});
export { WaveError as Error };

const HEADER = 44;
const ascii = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const opened = (file, mode) => {
  const given = typeof file === 'object' && typeof (file.read ?? file.write) === 'function';
  return { stream: given ? file : openFile(String(file), mode), owned: !given };
};

const header = (channels, width, rate, length) => {
  const out = new Uint8Array(HEADER);
  const view = new DataView(out.buffer);
  out.set(ascii('RIFF'), 0);
  view.setUint32(4, 36 + length, true);
  out.set(ascii('WAVEfmt '), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * width, true);
  view.setUint16(32, channels * width, true);
  view.setUint16(34, width * 8, true);
  out.set(ascii('data'), 36);
  view.setUint32(40, length, true);
  return out;
};

const WaveWrite = cls(
  class Wave_write {
    constructor(file) {
      Object.assign(this, opened(file, 'wb'), { channels: 0, width: 0, rate: 0, written: 0, start: null, closed: false });
    }
    _locked() {
      if (this.written) throw WaveError('cannot change parameters after starting to write');
    }
    setnchannels(value) {
      this._locked();
      if (value < 1) throw WaveError('bad # of channels');
      this.channels = value;
    }
    setsampwidth(value) {
      this._locked();
      if (value < 1 || value > 4) throw WaveError('bad sample width');
      this.width = value;
    }
    setframerate(value) {
      this._locked();
      if (value <= 0) throw WaveError('bad frame rate');
      this.rate = Math.round(value);
    }
    setnframes() {
      this._locked();
    }
    setcomptype(type) {
      this._locked();
      if (type !== 'NONE') throw WaveError('unsupported compression type');
    }
    setparams(params) {
      const [channels, width, rate, , type = 'NONE'] = params;
      this.setnchannels(channels);
      this.setsampwidth(width);
      this.setframerate(rate);
      this.setcomptype(type);
    }
    getnframes() {
      return this.channels && this.width ? Math.floor(this.written / (this.channels * this.width)) : 0;
    }
    tell() {
      return this.getnframes();
    }
    _ready() {
      if (this.start !== null) return;
      if (!this.channels) throw WaveError('# channels not specified');
      if (!this.width) throw WaveError('sample width not specified');
      if (!this.rate) throw WaveError('sampling rate not specified');
      this.start = this.stream.tell();
      this.stream.write(header(this.channels, this.width, this.rate, 0));
    }
    writeframesraw(data) {
      this._ready();
      this.stream.write(data);
      this.written += data.length;
    }
    writeframes(data) {
      this.writeframesraw(data);
      this._patch();
    }
    _patch() {
      const end = this.stream.tell();
      this.stream.seek(this.start);
      this.stream.write(header(this.channels, this.width, this.rate, this.written));
      this.stream.seek(end);
    }
    close() {
      if (this.closed) return;
      try {
        this._ready();
        this._patch();
        this.stream.flush?.();
      } finally {
        this.closed = true;
        if (this.owned) this.stream.close();
      }
    }
    __enter__() {
      return this;
    }
    __exit__() {
      this.close();
    }
  },
);

const truncated = () => EOFError();
const parse = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const id = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 8) throw truncated();
  if (id(0) !== 'RIFF') throw WaveError('file does not start with RIFF id');
  if (id(8) !== 'WAVE') throw WaveError('not a WAVE file');
  let format = null;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const name = id(at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (name === 'fmt ') {
      if (size < 16 || body + 16 > bytes.length) throw truncated();
      const tag = view.getUint16(body, true);
      if (tag !== 1 && tag !== 0xfffe) throw WaveError(`unknown format: ${tag}`);
      format = { channels: view.getUint16(body + 2, true), rate: view.getUint32(body + 4, true), width: Math.floor((view.getUint16(body + 14, true) + 7) / 8) };
      if (!format.channels) throw WaveError('bad # of channels');
      if (!format.width) throw WaveError('bad sample width');
    } else if (name === 'data') {
      if (!format) throw WaveError('data chunk before fmt chunk');
      return { ...format, data: bytes.slice(body, body + size), frames: Math.floor(size / (format.channels * format.width)) };
    }
    at = body + size + (size % 2);
  }
  throw WaveError('fmt chunk and/or data chunk missing');
};

const WaveRead = cls(
  class Wave_read {
    constructor(file) {
      Object.assign(this, opened(file, 'rb'), { position: 0 });
      try {
        this.info = parse(this.stream.read());
      } catch (error) {
        this.close();
        throw error;
      }
    }
    getnchannels() {
      return this.info.channels;
    }
    getsampwidth() {
      return this.info.width;
    }
    getframerate() {
      return this.info.rate;
    }
    getnframes() {
      return this.info.frames;
    }
    getcomptype() {
      return 'NONE';
    }
    getcompname() {
      return 'not compressed';
    }
    getparams() {
      const values = [this.getnchannels(), this.getsampwidth(), this.getframerate(), this.getnframes(), 'NONE', 'not compressed'];
      const out = tup(...values);
      ['nchannels', 'sampwidth', 'framerate', 'nframes', 'comptype', 'compname'].forEach((name, i) => {
        out[name] = values[i];
      });
      return out;
    }
    readframes(count) {
      const size = this.info.channels * this.info.width;
      const from = this.position * size;
      const out = this.info.data.slice(from, count < 0 ? undefined : from + count * size);
      this.position += Math.floor(out.length / size);
      return out;
    }
    tell() {
      return this.position;
    }
    rewind() {
      this.position = 0;
    }
    setpos(position) {
      if (position < 0 || position > this.info.frames) throw WaveError('position not in range');
      this.position = position;
    }
    close() {
      if (this.owned) this.stream.close();
    }
    __enter__() {
      return this;
    }
    __exit__() {
      this.close();
    }
  },
);

export const open = (file, ...args) => {
  const named = takeKw(args) ?? {};
  const mode = args[0] ?? named.mode ?? file?.mode ?? 'rb';
  if (mode === 'r' || mode === 'rb') return WaveRead(file);
  if (mode === 'w' || mode === 'wb') return WaveWrite(file);
  throw ValueError("mode must be 'r', 'rb', 'w', or 'wb'");
};

import { ValueError, cls } from './core.js';

export const BytesIO = cls(
  class BytesIO {
    constructor(initial = new Uint8Array(0)) {
      this.data = initial;
      this.position = 0;
      this.closed = false;
    }
    read(n = -1) {
      const out = this.data.slice(this.position, n === null || n < 0 ? this.data.length : this.position + n);
      this.position += out.length;
      return out;
    }
    write(chunk) {
      const out = new Uint8Array(Math.max(this.data.length, this.position + chunk.length));
      out.set(this.data);
      out.set(chunk, this.position);
      this.data = out;
      this.position += chunk.length;
      return chunk.length;
    }
    seek(position, whence = 0) {
      this.position = position + (whence === 1 ? this.position : whence === 2 ? this.data.length : 0);
      if (this.position < 0) throw new ValueError('negative seek value');
      return this.position;
    }
    tell() {
      return this.position;
    }
    getvalue() {
      return this.data.slice();
    }
    getbuffer() {
      return this.data;
    }
    close() {
      this.closed = true;
    }
    __enter__() {
      return this;
    }
    __exit__() {
      this.close();
    }
  },
);
export const StringIO = cls(
  class StringIO {
    constructor(initial = '') {
      this.text = initial;
      this.position = 0;
    }
    write(chunk) {
      this.text = this.text.slice(0, this.position) + chunk + this.text.slice(this.position + chunk.length);
      this.position += chunk.length;
      return chunk.length;
    }
    read() {
      const out = this.text.slice(this.position);
      this.position = this.text.length;
      return out;
    }
    getvalue() {
      return this.text;
    }
    seek(position) {
      this.position = position;
      return position;
    }
    flush() {}
    isatty() {
      return false;
    }
  },
);
export const TextIOBase = cls(
  class TextIOBase {
    constructor(...args) {
      this.__init__(...args);
    }
    __init__() {}
    flush() {}
    isatty() {
      return false;
    }
    writable() {
      return false;
    }
    close() {}
  },
);

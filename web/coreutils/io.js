export class Input {
  constructor(text = '') {
    this.text = text;
    this.pos = 0;
  }

  atEnd() {
    return this.pos >= this.text.length;
  }

  readAll() {
    const rest = this.text.slice(this.pos);
    this.pos = this.text.length;
    return rest;
  }

  readLine(delim = '\n') {
    if (this.atEnd()) return null;
    const at = delim === '' ? this.text.indexOf('\0', this.pos) : this.text.indexOf(delim, this.pos);
    if (at < 0) {
      const line = this.text.slice(this.pos);
      this.pos = this.text.length;
      return { line, complete: false };
    }
    const line = this.text.slice(this.pos, at);
    this.pos = at + 1;
    return { line, complete: true };
  }

  readChars(count) {
    if (this.atEnd()) return null;
    const chunk = this.text.slice(this.pos, this.pos + count);
    this.pos += chunk.length;
    return chunk;
  }
}

export class BufferOut {
  constructor() {
    this.parts = [];
  }

  write(text) {
    this.parts.push(text);
  }

  text() {
    return this.parts.join('');
  }
}

export class NullOut {
  write() {}
}

export class FileOut {
  constructor(fs, path) {
    this.fs = fs;
    this.path = path;
    this.parts = [];
  }

  write(text) {
    this.parts.push(text);
  }

  close() {
    if (!this.parts.length) return;
    const text = this.parts.join('');
    this.parts = [];
    this.fs.appendFileSync(this.path, text);
  }
}

export class ClosedOut {
  write() {
    throw Object.assign(new Error('Bad file descriptor'), { code: 'EBADF' });
  }
}

export class ExitSignal {
  constructor(code) {
    this.code = code;
  }
}

export class ReturnSignal {
  constructor(code) {
    this.code = code;
  }
}

export class LoopSignal {
  constructor(kind, levels) {
    this.kind = kind;
    this.levels = levels;
  }
}

export class CancelSignal {}

export const errorText = (error) => {
  switch (error?.code) {
    case 'ENOENT': return 'No such file or directory';
    case 'EISDIR': return 'Is a directory';
    case 'ENOTDIR': return 'Not a directory';
    case 'EEXIST': return 'File exists';
    case 'ENOTEMPTY': return 'Directory not empty';
    case 'EACCES': return 'Permission denied';
    case 'EPERM': return 'Operation not permitted';
    case 'EINVAL': return 'Invalid argument';
    default: return error?.message ?? String(error);
  }
};

export const newVar = (s) => ({ s, arr: null, assoc: null, exported: false, readonly: false, integer: false, upper: false, lower: false });

export const cloneVar = (v) => ({ ...v, arr: v.arr ? [...v.arr] : null, assoc: v.assoc ? new Map(v.assoc) : null });

export const quoteArg = (value) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(value) ? value : "'" + value.replace(/'/g, "'\\''") + "'");

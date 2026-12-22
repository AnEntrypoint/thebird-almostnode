import { posix } from 'gm-lib';
import { ioCallback } from './node-activity.js';
import { installFsStreams } from './node-fs-streams.js';

export const pathString = (path) => {
  if (typeof path === 'string') return path;
  if (path instanceof URL || (path !== null && typeof path === 'object' && typeof path.href === 'string' && typeof path.protocol === 'string')) {
    if (path.protocol !== 'file:') throw Object.assign(new TypeError('The URL must be of scheme file'), { code: 'ERR_INVALID_URL_SCHEME' });
    return decodeURIComponent(path.pathname);
  }
  return ArrayBuffer.isView(path) ? new TextDecoder().decode(path) : String(path);
};

const nodeError = (code, errno, syscall, path, text) => Object.assign(new Error(`${code}: ${text}, ${syscall} '${path}'`), { errno, code, syscall, path });

const expandBraces = (pattern) => {
  const open = pattern.indexOf('{');
  if (open === -1) return [pattern];
  let depth = 0;
  for (let at = open; at < pattern.length; at++) {
    if (pattern[at] === '{') depth += 1;
    else if (pattern[at] === '}' && --depth === 0) {
      const parts = [];
      let start = open + 1;
      let level = 0;
      for (let inner = open + 1; inner < at; inner++) {
        if (pattern[inner] === '{') level += 1;
        else if (pattern[inner] === '}') level -= 1;
        else if (pattern[inner] === ',' && level === 0) {
          parts.push(pattern.slice(start, inner));
          start = inner + 1;
        }
      }
      parts.push(pattern.slice(start, at));
      return parts.flatMap((part) => expandBraces(pattern.slice(0, open) + part + pattern.slice(at + 1)));
    }
  }
  return [pattern];
};

const segmentRegex = (segment) => {
  let text = '';
  for (let at = 0; at < segment.length; at++) {
    const char = segment[at];
    if (char === '*') text += '[^/]*';
    else if (char === '?') text += '[^/]';
    else if (char === '[') {
      const close = segment.indexOf(']', at + 1);
      if (close === -1) text += '\\[';
      else {
        text += `[${segment.slice(at + 1, close).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`;
        at = close;
      }
    } else text += char.replace(/[.+^${}()|\\]/g, '\\$&');
  }
  return new RegExp(`^${text}$`);
};

const matcherOf = (pattern) => {
  const segments = pattern.split('/').filter((part, index) => part !== '' || index === 0).map((part) => (part === '**' ? '**' : segmentRegex(part)));
  const match = (parts, at, index) => {
    if (index === segments.length) return at === parts.length;
    const segment = segments[index];
    if (segment === '**') {
      for (let skip = at; skip <= parts.length; skip++) {
        if (skip > at && parts[skip - 1].startsWith('.')) break;
        if (match(parts, skip, index + 1)) return true;
      }
      return false;
    }
    if (at >= parts.length) return false;
    if (parts[at].startsWith('.') && !segment.source.startsWith('^\\.')) return false;
    return segment.test(parts[at]) && match(parts, at + 1, index + 1);
  };
  return (path) => match(path.split('/'), 0, 0);
};

export const installMoreFs = (shim, where) => {
  installFsStreams(shim);
  const isDirectory = (path) => {
    try {
      return shim.statSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const walk = function* (root, relative = '') {
    let names;
    try {
      names = shim.readdirSync(relative ? posix.join(root, relative) : root);
    } catch {
      return;
    }
    for (const name of names) {
      const path = relative ? `${relative}/${name}` : name;
      yield path;
      if (isDirectory(posix.join(root, path))) yield* walk(root, path);
    }
  };
  const literalBase = (pattern) => {
    const parts = pattern.split('/');
    const literal = [];
    while (parts.length > 1 && !/[*?[\]{}]/.test(parts[0])) literal.push(parts.shift());
    return { base: literal.join('/') || (pattern.startsWith('/') ? '/' : ''), rest: parts.join('/') };
  };
  const globSync = (patterns, options = {}) => {
    const cwd = where(options.cwd ?? '.');
    const list = (Array.isArray(patterns) ? patterns : [patterns]).flatMap((pattern) => expandBraces(String(pattern)));
    const excluded = typeof options.exclude === 'function' ? options.exclude : Array.isArray(options.exclude) ? ((path) => options.exclude.some((pattern) => matcherOf(pattern)(path))) : () => false;
    const found = new Set();
    for (const pattern of list) {
      const { base, rest } = literalBase(pattern);
      const root = posix.resolve(cwd, base || '.');
      const matches = matcherOf(rest);
      for (const path of walk(root)) {
        if (!matches(path)) continue;
        const shown = base ? posix.join(base, path) : path;
        if (!excluded(shown)) found.add(shown);
      }
    }
    const paths = [...found].sort();
    if (!options.withFileTypes) return paths;
    return paths.map((path) => {
      const full = path.startsWith('/') ? path : `${cwd}/${path}`;
      const stat = shim.lstatSync(full);
      return Object.assign(Object.create({ isFile: () => stat.isFile(), isDirectory: () => stat.isDirectory(), isSymbolicLink: () => stat.isSymbolicLink?.() ?? false, isBlockDevice: () => false, isCharacterDevice: () => false, isFIFO: () => false, isSocket: () => false }), { name: posix.basename(full), parentPath: posix.dirname(full), path: posix.dirname(full) });
    });
  };
  const cpSync = (source, destination, options = {}) => {
    const from = where(source);
    const to = where(destination);
    const copy = (src, dest) => {
      if (options.filter && !options.filter(src, dest)) return;
      const stat = shim.lstatSync(src);
      if (stat.isSymbolicLink?.()) {
        if (shim.existsSync(dest)) shim.rmSync(dest, { force: true });
        shim.symlinkSync(shim.readlinkSync(src), dest);
        return;
      }
      if (stat.isDirectory()) {
        if (!options.recursive) {
          const error = new Error(`Recursive option is required to copy a directory: ${src}`);
          error.code = 'ERR_FS_EISDIR';
          throw error;
        }
        shim.mkdirSync(dest, { recursive: true });
        for (const name of shim.readdirSync(src)) copy(`${src}/${name}`, `${dest}/${name}`);
        return;
      }
      if (shim.existsSync(dest)) {
        if (options.errorOnExist && options.force === false) throw nodeError('EEXIST', -17, 'cp', dest, 'file already exists');
        if (options.force === false) return;
      }
      shim.writeFileSync(dest, shim.readFileSync(src));
      if (options.preserveTimestamps) shim.utimesSync(dest, stat.atime, stat.mtime);
    };
    if (!shim.existsSync(from)) throw nodeError('ENOENT', -2, 'lstat', from, 'no such file or directory');
    if (isDirectory(from) && (to === from || to.startsWith(`${from}/`))) {
      const error = new Error(`Cannot copy ${from} to a subdirectory of self ${to}`);
      error.code = 'ERR_FS_CP_EINVAL';
      throw error;
    }
    copy(from, isDirectory(to) && !isDirectory(from) ? `${to}/${posix.basename(from)}` : to);
  };
  const truncateSync = (path, length = 0) => {
    const content = shim.readFileSync(path);
    const next = new Uint8Array(length);
    next.set(content.subarray(0, Math.min(length, content.length)));
    shim.writeFileSync(path, next);
  };
  class Dir {
    #entries;
    constructor(path, entries) {
      this.path = path;
      this.#entries = entries;
    }
    readSync() {
      return this.#entries.shift() ?? null;
    }
    read(callback) {
      const entry = this.readSync();
      if (callback) ioCallback(() => callback(null, entry));
      else return Promise.resolve(entry);
    }
    closeSync() {
      this.#entries = [];
    }
    close(callback) {
      this.closeSync();
      if (callback) ioCallback(() => callback(null));
      else return Promise.resolve();
    }
    async *[Symbol.asyncIterator]() {
      for (let entry = this.readSync(); entry !== null; entry = this.readSync()) yield entry;
    }
    *entries() {
      for (let entry = this.readSync(); entry !== null; entry = this.readSync()) yield entry;
    }
  }
  const opendirSync = (path) => new Dir(pathString(path), shim.readdirSync(path, { withFileTypes: true }));
  class FileHandle {
    #fd;
    constructor(fd, path) {
      this.#fd = fd;
      this.path = path;
    }
    get fd() {
      return this.#fd;
    }
    #open(syscall) {
      if (this.#fd !== -1) return this.#fd;
      throw Object.assign(new Error('file closed'), { code: 'EBADF', syscall });
    }
    async read(buffer, offset, length, position) {
      const fd = this.#open('read');
      if (buffer === undefined || (buffer !== null && typeof buffer === 'object' && !ArrayBuffer.isView(buffer))) {
        const options = buffer ?? {};
        buffer = options.buffer ?? globalThis.Buffer.alloc(16384);
        ({ offset = 0, length = buffer.byteLength - offset, position = null } = options);
      }
      const bytesRead = shim.readSync(fd, buffer, offset ?? 0, length ?? buffer.byteLength - (offset ?? 0), position ?? null);
      return { bytesRead, buffer };
    }
    async write(data, ...rest) {
      const bytesWritten = shim.writeSync(this.#open('write'), data, ...rest);
      return { bytesWritten, buffer: data };
    }
    async readFile(options) {
      this.#open('read');
      return shim.readFileSync(this.path, options);
    }
    async writeFile(data, options) {
      const fd = this.#open('write');
      const encoding = typeof options === 'string' ? options : options?.encoding;
      shim.writeSync(fd, typeof data === 'string' ? globalThis.Buffer.from(data, encoding ?? 'utf8') : globalThis.Buffer.from(data));
    }
    async appendFile(data, options) {
      await this.writeFile(data, options);
    }
    async stat() {
      return shim.fstatSync(this.#open('fstat'));
    }
    async truncate(length = 0) {
      shim.ftruncateSync(this.#open('ftruncate'), length);
    }
    async sync() {
      this.#open('fsync');
    }
    async datasync() {
      this.#open('fdatasync');
    }
    async close() {
      if (this.#fd === -1) return;
      const fd = this.#fd;
      this.#fd = -1;
      shim.closeSync(fd);
    }
    async *readLines() {
      this.#open('read');
      try {
        const lines = shim.readFileSync(this.path, 'utf8').split(/\r?\n/);
        if (lines.at(-1) === '') lines.pop();
        yield* lines;
      } finally {
        await this.close();
      }
    }
    createReadStream(options) {
      this.#open('read');
      return shim.createReadStream(null, { ...options, fd: this });
    }
    createWriteStream(options) {
      this.#open('write');
      return shim.createWriteStream(null, { ...options, fd: this });
    }
    async [Symbol.asyncDispose]() {
      await this.close();
    }
  }
  const sync = { globSync, cpSync, truncateSync, opendirSync };
  for (const [name, fn] of Object.entries(sync)) if (typeof shim[name] !== 'function') shim[name] = fn;
  if (shim.promises) {
    const promised = (fn) => async (...args) => fn(...args);
    shim.promises.cp ??= promised(cpSync);
    shim.promises.truncate ??= promised(truncateSync);
    shim.promises.opendir ??= promised(opendirSync);
    shim.promises.open ??= async (path, flags = 'r', mode) => new FileHandle(shim.openSync(path, flags, mode), where(path));
    shim.promises.glob ??= async function* (patterns, options) {
      yield* globSync(patterns, options);
    };
  }
};

export const CALLBACK_SHAPES = {
  exists: (sync) => (path, callback) => ioCallback(() => callback(sync(path))),
  read: (sync) => (fd, buffer, ...rest) => {
    const callback = rest.pop();
    let read;
    try {
      read = sync(fd, buffer, ...rest);
    } catch (error) {
      ioCallback(() => callback(error));
      return;
    }
    ioCallback(() => callback(null, read, buffer));
  },
  write: (sync) => (fd, data, ...rest) => {
    const callback = rest.pop();
    let written;
    try {
      written = sync(fd, data, ...rest);
    } catch (error) {
      ioCallback(() => callback(error));
      return;
    }
    ioCallback(() => callback(null, written, data));
  },
};

import { EventEmitter } from './engine/shims/events.js';
import { ioCallback } from './node-activity.js';
import { abortError, codedError } from './node-errors.js';

const closedDir = () => codedError(Error, 'ERR_DIR_CLOSED', 'Directory handle was closed');

export class Dir {
  #entries;
  constructor(path, entries) {
    Object.defineProperty(this, 'path', { value: path, enumerable: true });
    this.#entries = entries;
  }
  #open() {
    if (this.#entries === null) throw closedDir();
    return this.#entries;
  }
  readSync() {
    return this.#open().shift() ?? null;
  }
  read(callback) {
    if (callback === undefined) return new Promise((resolve) => resolve(this.readSync()));
    const entry = this.readSync();
    ioCallback(() => callback(null, entry));
    return undefined;
  }
  closeSync() {
    this.#open();
    this.#entries = null;
  }
  close(callback) {
    if (callback === undefined) return new Promise((resolve) => resolve(this.closeSync()));
    this.closeSync();
    ioCallback(() => callback(null));
    return undefined;
  }
  async *entries() {
    try {
      for (let entry = this.readSync(); entry !== null; entry = this.readSync()) yield entry;
    } finally {
      if (this.#entries !== null) this.closeSync();
    }
  }
  [Symbol.asyncIterator]() {
    return this.entries();
  }
  async [Symbol.asyncDispose]() {
    if (this.#entries !== null) this.closeSync();
  }
  [Symbol.dispose]() {
    if (this.#entries !== null) this.closeSync();
  }
}

const isChunked = (data) => typeof data === 'object' && data !== null && !ArrayBuffer.isView(data) && (Symbol.asyncIterator in data || Symbol.iterator in data);

const plain = (fields) => Object.assign(Object.create(null), fields);

export const createFileHandles = (shim, promised) => {
  class FileHandle extends EventEmitter {
    #fd;
    constructor(fd) {
      super();
      this.#fd = fd;
    }
    #run(syscall, work) {
      return promised(() => {
        if (this.#fd === -1) throw codedError(Error, 'EBADF', 'file closed', { syscall });
        return work(this.#fd);
      });
    }
    get fd() {
      return this.#fd;
    }
    getAsyncId() {
      return 0;
    }
    appendFile(data, options) {
      return this.writeFile(data, options);
    }
    chmod(mode) {
      return this.#run('fchmod', (fd) => shim.fchmodSync(fd, mode));
    }
    chown(uid, gid) {
      return this.#run('fchown', (fd) => shim.fchownSync(fd, uid, gid));
    }
    datasync() {
      return this.#run('fdatasync', (fd) => shim.fdatasyncSync(fd));
    }
    sync() {
      return this.#run('fsync', (fd) => shim.fsyncSync(fd));
    }
    read(buffer, offset, length, position) {
      return this.#run('read', (fd) => {
        const whole = !ArrayBuffer.isView(buffer);
        const target = whole ? buffer?.buffer ?? globalThis.Buffer.alloc(16384) : buffer;
        const bytesRead = whole ? shim.readSync(fd, target, buffer ?? {}) : shim.readSync(fd, target, offset, length, position);
        return plain({ bytesRead, buffer: target });
      });
    }
    readv(buffers, position) {
      return this.#run('read', (fd) => plain({ bytesRead: shim.readvSync(fd, buffers, position), buffers }));
    }
    readFile(options) {
      return this.#run('readFile', (fd) => shim.readFileSync(fd, options));
    }
    readLines(options) {
      const { createInterface } = shim.lineReader();
      return createInterface({ input: this.createReadStream(options), crlfDelay: Infinity });
    }
    readableWebStream() {
      return new globalThis.ReadableStream({
        type: 'bytes',
        pull: async (controller) => {
          const { bytesRead, buffer } = await this.read();
          if (bytesRead > 0) controller.enqueue(new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead).slice());
          else controller.close();
        },
      });
    }
    stat(options) {
      return this.#run('fstat', (fd) => shim.fstatSync(fd, options));
    }
    truncate(length = 0) {
      return this.#run('ftruncate', (fd) => shim.ftruncateSync(fd, length));
    }
    utimes(atime, mtime) {
      return this.#run('futime', (fd) => shim.futimesSync(fd, atime, mtime));
    }
    write(buffer, offset, length, position) {
      return this.#run('write', (fd) => plain({ bytesWritten: shim.writeSync(fd, buffer, offset, length, position), buffer }));
    }
    writev(buffers, position) {
      return this.#run('write', (fd) => plain({ bytesWritten: shim.writevSync(fd, buffers, position), buffers }));
    }
    async writeFile(data, options) {
      if (!isChunked(data)) return this.#run('writeFile', (fd) => shim.writeFileSync(fd, data, options));
      for await (const chunk of data) {
        if (options?.signal?.aborted) throw abortError(options.signal);
        await this.writeFile(chunk, options);
      }
      return undefined;
    }
    close() {
      if (this.#fd === -1) return Promise.resolve();
      const fd = this.#fd;
      this.#fd = -1;
      return promised(() => shim.closeSync(fd)).then(() => {
        this.emit('close');
      });
    }
    createReadStream(options) {
      return shim.createReadStream(undefined, { ...options, fd: this });
    }
    createWriteStream(options) {
      return shim.createWriteStream(undefined, { ...options, fd: this });
    }
    [Symbol.asyncDispose]() {
      return this.close();
    }
  }
  const open = (path, flags, mode) => promised(() => new FileHandle(shim.openSync(path, flags, mode)));
  const writeThrough = (flag) => async (target, data, options) => {
    if (options?.signal?.aborted) throw abortError(options.signal);
    if (target instanceof FileHandle) return target.writeFile(data, options);
    const name = flag === 'a' ? 'appendFileSync' : 'writeFileSync';
    if (!isChunked(data)) return promised(() => shim[name](target, data, options), options?.signal);
    const handle = await open(target, options?.flag ?? flag, options?.mode);
    try {
      return await handle.writeFile(data, options);
    } finally {
      await handle.close();
    }
  };
  const readFile = (target, options) => (target instanceof FileHandle ? target.readFile(options) : promised(() => shim.readFileSync(target, options), options?.signal));
  return { open, readFile, writeFile: writeThrough('w'), appendFile: writeThrough('a') };
};

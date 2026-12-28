import { call, callSync, failure } from '../bridge.js';
import { Buffer } from './buffer.js';
import EventEmitter from './events.js';
import { resolve } from './path.js';
import { Readable, Writable } from './stream.js';

const F_OK = 0;
const R_OK = 4;
const W_OK = 2;
const X_OK = 1;
export const constants = {
  F_OK, R_OK, W_OK, X_OK,
  O_RDONLY: 0, O_WRONLY: 1, O_RDWR: 2, O_CREAT: 0o100, O_EXCL: 0o200, O_NOCTTY: 0o400, O_TRUNC: 0o1000, O_APPEND: 0o2000, O_NONBLOCK: 0o4000, O_DSYNC: 0o10000, O_SYNC: 0o4010000, O_DIRECTORY: 0o40000, O_NOFOLLOW: 0o100000, O_NOATIME: 0o1000000,
  S_IFMT: 0o170000, S_IFREG: 0o100000, S_IFDIR: 0o040000, S_IFCHR: 0o020000, S_IFBLK: 0o060000, S_IFIFO: 0o010000, S_IFLNK: 0o120000, S_IFSOCK: 0o140000,
  S_IRWXU: 0o700, S_IRUSR: 0o400, S_IWUSR: 0o200, S_IXUSR: 0o100, S_IRWXG: 0o070, S_IRGRP: 0o040, S_IWGRP: 0o020, S_IXGRP: 0o010, S_IRWXO: 0o007, S_IROTH: 0o004, S_IWOTH: 0o002, S_IXOTH: 0o001,
  COPYFILE_EXCL: 1, COPYFILE_FICLONE: 2, COPYFILE_FICLONE_FORCE: 4,
};
const FLAGS = { r: 0, rs: 0, 'r+': 2, 'rs+': 2, w: 0o1101, wx: 0o1301, xw: 0o1301, 'w+': 0o1102, 'wx+': 0o1302, 'xw+': 0o1302, a: 0o2101, ax: 0o2301, xa: 0o2301, 'a+': 0o2102, 'ax+': 0o2302, 'xa+': 0o2302, as: 0o2101, 'as+': 0o2102 };

const flagsOf = (flags = 'r') => (typeof flags === 'number' ? flags : FLAGS[flags] ?? (() => {
  throw new TypeError(`unknown file flags ${flags}`);
})());
const modeOf = (mode, fallback) => (mode === undefined || mode === null ? fallback : typeof mode === 'string' ? parseInt(mode, 8) : mode);
const at = (value) => {
  if (value instanceof URL) return decodeURIComponent(value.pathname);
  const text = typeof value === 'string' ? value : Buffer.from(value).toString();
  if (text === '') return text;
  return resolve(text);
};
const encodingOf = (options) => (typeof options === 'string' ? options : options?.encoding);
const decoded = (bytes, encoding) => {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return encoding && encoding !== 'buffer' ? buffer.toString(encoding) : buffer;
};
const encoded = (data, encoding) => (typeof data === 'string' ? Buffer.from(data, encoding || 'utf8') : new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength));
const named = (name, encoding) => (encoding === 'buffer' ? Buffer.from(name) : name);

const KINDS = { isFile: 0o100000, isDirectory: 0o040000, isSymbolicLink: 0o120000, isBlockDevice: 0o060000, isCharacterDevice: 0o020000, isFIFO: 0o010000, isSocket: 0o140000 };
export class Stats {
  constructor([dev, ino, mode, nlink, uid, gid, rdev, size, blksize, blocks, atimeMs, mtimeMs, ctimeMs], big) {
    Object.assign(this, { dev, ino, mode, nlink, uid, gid, rdev, size, blksize, blocks, atimeMs, mtimeMs, ctimeMs, birthtimeMs: ctimeMs });
    for (const time of ['atime', 'mtime', 'ctime', 'birthtime']) this[time] = new Date(this[`${time}Ms`]);
    if (!big) return;
    for (const key of ['dev', 'ino', 'mode', 'nlink', 'uid', 'gid', 'rdev', 'size', 'blksize', 'blocks', 'atimeMs', 'mtimeMs', 'ctimeMs', 'birthtimeMs']) this[key] = BigInt(Math.trunc(this[key]));
    for (const time of ['atime', 'mtime', 'ctime', 'birthtime']) this[`${time}Ns`] = this[`${time}Ms`] * 1_000_000n;
  }
}
export class Dirent {
  constructor(name, mode, parentPath) {
    this.name = name;
    this.parentPath = parentPath;
    this.path = parentPath;
    Object.defineProperty(this, 'mode', { value: mode });
  }
}
for (const [test, kind] of Object.entries(KINDS)) {
  Dirent.prototype[test] = function () {
    return this.mode === kind;
  };
  Stats.prototype[test] = function () {
    return (Number(this.mode) & 0o170000) === kind;
  };
}

const listed = ({ result }, path, options) => {
  const encoding = encodingOf(options);
  return result.map(([relative, mode]) => {
    if (!options?.withFileTypes) return named(relative, encoding);
    const cut = relative.lastIndexOf('/');
    return new Dirent(named(relative.slice(cut + 1), encoding), mode, cut < 0 ? path : `${path}/${relative.slice(0, cut)}`);
  });
};

const OPERATIONS = {
  stat: (path, options) => ['stat', { path: at(path) }, undefined, ({ result }) => new Stats(result, options?.bigint)],
  lstat: (path, options) => ['lstat', { path: at(path) }, undefined, ({ result }) => new Stats(result, options?.bigint)],
  fstat: (fd, options) => ['fstat', { fd }, undefined, ({ result }) => new Stats(result, options?.bigint)],
  statfs: (path) => ['statfs', { path: at(path) }, undefined, ({ result }) => result],
  access: (path, mode = F_OK) => ['access', { path: at(path), mode }],
  readdir: (path, options) => ['readdir', { path: at(path), recursive: options?.recursive === true }, undefined, (reply) => listed(reply, at(path), options)],
  readFile: (path, options) => [typeof path === 'number' ? 'readall' : 'readfile', typeof path === 'number' ? { fd: path } : { path: at(path), flags: flagsOf(options?.flag) }, undefined, ({ body }) => decoded(body, encodingOf(options))],
  writeFile: (path, data, options) => [typeof path === 'number' ? 'writeall' : 'writefile', typeof path === 'number' ? { fd: path } : { path: at(path), flags: flagsOf(options?.flag ?? 'w'), mode: modeOf(options?.mode, 0o666) }, encoded(data, encodingOf(options))],
  appendFile: (path, data, options) => [typeof path === 'number' ? 'writeall' : 'writefile', typeof path === 'number' ? { fd: path } : { path: at(path), flags: flagsOf(options?.flag ?? 'a'), mode: modeOf(options?.mode, 0o666) }, encoded(data, encodingOf(options))],
  mkdir: (path, options) => ['mkdir', { path: at(path), recursive: options?.recursive === true, mode: modeOf(typeof options === 'object' ? options.mode : options, 0o777) }, undefined, ({ result }) => result ?? undefined],
  mkdtemp: (prefix) => ['mkdtemp', { path: at(prefix) }, undefined, ({ result }) => result],
  rm: (path, options) => ['rm', { path: at(path), recursive: options?.recursive === true, force: options?.force === true }],
  rmdir: (path, options) => [options?.recursive ? 'rm' : 'rmdir', { path: at(path), recursive: true, force: false }],
  unlink: (path) => ['unlink', { path: at(path) }],
  rename: (from, to) => ['rename', { path: at(from), to: at(to) }],
  copyFile: (from, to, flags = 0) => ['copy', { path: at(from), to: at(to), exclusive: (flags & 1) !== 0 }],
  cp: (from, to, options) => ['cp', { path: at(from), to: at(to), recursive: options?.recursive === true, force: options?.force !== false, errorOnExist: options?.errorOnExist === true }],
  link: (from, to) => ['link', { path: at(from), to: at(to) }],
  symlink: (target, path) => ['symlink', { path: at(path), target: String(target) }],
  readlink: (path, options) => ['readlink', { path: at(path) }, undefined, ({ result }) => named(result, encodingOf(options))],
  realpath: (path, options) => ['realpath', { path: at(path) }, undefined, ({ result }) => named(result, encodingOf(options))],
  chmod: (path, mode) => ['chmod', { path: at(path), mode: modeOf(mode) }],
  lchmod: (path, mode) => ['chmod', { path: at(path), mode: modeOf(mode) }],
  fchmod: (fd, mode) => ['fchmod', { fd, mode: modeOf(mode) }],
  chown: (path, uid, gid) => ['chown', { path: at(path), uid, gid }],
  lchown: (path, uid, gid) => ['chown', { path: at(path), uid, gid, link: true }],
  fchown: (fd, uid, gid) => ['fchown', { fd, uid, gid }],
  utimes: (path, atime, mtime) => ['utimes', { path: at(path), atime: seconds(atime), mtime: seconds(mtime) }],
  lutimes: (path, atime, mtime) => ['utimes', { path: at(path), atime: seconds(atime), mtime: seconds(mtime), link: true }],
  futimes: (fd, atime, mtime) => ['futimes', { fd, atime: seconds(atime), mtime: seconds(mtime) }],
  truncate: (path, length = 0) => ['truncate', { path: at(path), length }],
  ftruncate: (fd, length = 0) => ['ftruncate', { fd, length }],
  fsync: (fd) => ['fsync', { fd }],
  fdatasync: (fd) => ['fsync', { fd }],
  open: (path, flags, mode) => ['open', { path: at(path), flags: flagsOf(flags), mode: modeOf(mode, 0o666) }, undefined, ({ result }) => result],
  close: (fd) => ['close', { fd }],
  read: (fd, buffer, offset, length, position) => ['pread', { fd, length, position: position === null || position === undefined || position === -1 ? null : Number(position) }, undefined, ({ body }) => (buffer.set(body, offset), body.length)],
  write: (fd, buffer, offset, length, position) => {
    const bytes = typeof buffer === 'string' ? Buffer.from(buffer, typeof length === 'string' ? length : 'utf8') : new Uint8Array(buffer.buffer, buffer.byteOffset + (offset ?? 0), length ?? buffer.byteLength - (offset ?? 0));
    const where = typeof buffer === 'string' ? offset : position;
    return ['pwrite', { fd, position: where === null || where === undefined || where === -1 ? null : Number(where) }, bytes, ({ result }) => result];
  },
};

function seconds(value) {
  return typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : value.getTime() / 1000;
}

const sync = (name) => (...args) => {
  const [op, fields, body, map] = OPERATIONS[name](...args);
  const reply = callSync(op, fields, body);
  return map?.(reply);
};
const later = (name) => async (...args) => {
  const [op, fields, body, map] = OPERATIONS[name](...args);
  const reply = await call(op, fields, body);
  return map?.(reply);
};

const promised = Object.fromEntries(Object.keys(OPERATIONS).map((name) => [name, later(name)]));

const chunked = async (data) => {
  if (typeof data === 'string' || ArrayBuffer.isView(data) || data instanceof ArrayBuffer) return data;
  const chunks = [];
  for await (const chunk of data) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks);
};

export class FileHandle extends EventEmitter {
  constructor(fd) {
    super();
    this.fd = fd;
  }

  async read(buffer, offset = 0, length, position = null) {
    const options = buffer && !ArrayBuffer.isView(buffer) ? buffer : { buffer, offset, length, position };
    const target = options.buffer ?? Buffer.alloc(16384);
    const start = options.offset ?? 0;
    const bytesRead = await promised.read(this.fd, target, start, options.length ?? target.byteLength - start, options.position ?? null);
    return { bytesRead, buffer: target };
  }

  async write(buffer, offset, length, position) {
    const bytesWritten = await promised.write(this.fd, buffer, offset, length, position);
    return { bytesWritten, buffer };
  }

  async writev(buffers, position) {
    let bytesWritten = 0;
    for (const buffer of buffers) bytesWritten += await promised.write(this.fd, buffer, 0, buffer.byteLength, position === undefined || position === null ? null : position + bytesWritten);
    return { bytesWritten, buffers };
  }

  readFile(options) {
    return promised.readFile(this.fd, options);
  }

  async writeFile(data, options) {
    return promised.writeFile(this.fd, await chunked(data), options);
  }

  async appendFile(data, options) {
    return promised.writeFile(this.fd, await chunked(data), options);
  }

  stat(options) {
    return promised.fstat(this.fd, options);
  }

  truncate(length) {
    return promised.ftruncate(this.fd, length);
  }

  sync() {
    return promised.fsync(this.fd);
  }

  datasync() {
    return promised.fsync(this.fd);
  }

  chmod(mode) {
    return promised.fchmod(this.fd, mode);
  }

  chown(uid, gid) {
    return promised.fchown(this.fd, uid, gid);
  }

  utimes(atime, mtime) {
    return promised.futimes(this.fd, atime, mtime);
  }

  createReadStream(options) {
    return createReadStream(undefined, { ...options, fd: this });
  }

  createWriteStream(options) {
    return createWriteStream(undefined, { ...options, fd: this });
  }

  async close() {
    if (this.fd < 0) return;
    const { fd } = this;
    this.fd = -1;
    await promised.close(fd);
    this.emit('close');
  }

  [Symbol.asyncDispose]() {
    return this.close();
  }
}

const descriptor = (value) => (value instanceof FileHandle ? value.fd : value);
const handled = (name) => (target, ...rest) => promised[name](descriptor(target), ...rest);

export function createReadStream(path, options) {
  const settings = typeof options === 'string' ? { encoding: options } : options ?? {};
  let fd = descriptor(settings.fd);
  let position = settings.start;
  const end = settings.end ?? Infinity;
  const size = settings.highWaterMark ?? 65536;
  const stream = new Readable({
    highWaterMark: size,
    encoding: settings.encoding,
    construct(done) {
      if (fd !== undefined) return done();
      return promised.open(path, settings.flags ?? 'r', settings.mode).then((opened) => {
        fd = opened;
        stream.fd = fd;
        stream.emit('open', fd);
        done();
      }, done);
    },
    read(wanted) {
      const length = Math.min(wanted || size, end === Infinity ? Infinity : end - (position ?? 0) + 1);
      if (length <= 0) return this.push(null);
      const buffer = Buffer.alloc(length);
      return promised.read(fd, buffer, 0, length, position ?? null).then((read) => {
        if (position !== undefined) position += read;
        stream.bytesRead += read;
        stream.push(read ? buffer.subarray(0, read) : null);
      }, (error) => stream.destroy(error));
    },
    destroy(error, done) {
      if (fd === undefined || settings.autoClose === false) return done(error);
      return promised.close(fd).then(() => done(error), (closing) => done(error ?? closing));
    },
  });
  stream.bytesRead = 0;
  stream.path = path;
  return stream;
}

export function createWriteStream(path, options) {
  const settings = typeof options === 'string' ? { encoding: options } : options ?? {};
  let fd = descriptor(settings.fd);
  let position = settings.start;
  const stream = new Writable({
    construct(done) {
      if (fd !== undefined) return done();
      return promised.open(path, settings.flags ?? 'w', settings.mode).then((opened) => {
        fd = opened;
        stream.fd = fd;
        stream.emit('open', fd);
        done();
      }, done);
    },
    write(chunk, encoding, done) {
      const bytes = encoded(chunk, encoding === 'buffer' ? undefined : encoding);
      promised.write(fd, bytes, 0, bytes.byteLength, position ?? null).then(() => {
        if (position !== undefined) position += bytes.byteLength;
        stream.bytesWritten += bytes.byteLength;
        done();
      }, done);
    },
    destroy(error, done) {
      if (fd === undefined || settings.autoClose === false) return done(error);
      return promised.close(fd).then(() => done(error), (closing) => done(error ?? closing));
    },
  });
  stream.bytesWritten = 0;
  stream.path = path;
  return stream;
}

const opendir = async (path) => {
  const entries = await promised.readdir(path, { withFileTypes: true });
  const next = () => entries.shift() ?? null;
  return {
    path: at(path),
    read: async () => next(),
    readSync: next,
    close: async () => {},
    closeSync: () => {},
    async *[Symbol.asyncIterator]() {
      for (let entry = next(); entry; entry = next()) yield entry;
    },
    [Symbol.asyncDispose]: async () => {},
  };
};

export const promises = {
  ...promised,
  opendir,
  constants,
  open: async (path, flags, mode) => new FileHandle(await promised.open(path, flags, mode)),
  readFile: handled('readFile'),
  writeFile: async (target, data, options) => promised.writeFile(descriptor(target), await chunked(data), options),
  appendFile: async (target, data, options) => promised.appendFile(descriptor(target), await chunked(data), options),
  exists: (path) => promised.access(path).then(() => true, () => false),
  watch: async function* () {},
};
for (const name of ['read', 'write', 'close', 'fstat', 'fsync', 'fdatasync', 'ftruncate', 'fchmod', 'fchown', 'futimes']) delete promises[name];

const called = (work) => (...args) => {
  const done = args.pop();
  if (typeof done !== 'function') throw new TypeError('the callback must be a function');
  work(...args.filter((each) => each !== undefined)).then((value) => done(null, value), (error) => done(error));
};
const callbacks = Object.fromEntries(Object.keys(OPERATIONS).map((name) => [name, called(promised[name])]));
callbacks.read = (fd, buffer, offset, length, position, done) => {
  const [target, from, count, where, finish] = typeof buffer === 'function' ? [Buffer.alloc(16384), 0, 16384, null, buffer] : ArrayBuffer.isView(buffer) ? [buffer, offset, length, position, done] : [buffer.buffer ?? Buffer.alloc(16384), buffer.offset ?? 0, buffer.length ?? 16384, buffer.position ?? null, offset];
  promised.read(fd, target, from, count, where).then((read) => finish(null, read, target), (error) => finish(error, 0, target));
};
callbacks.write = (fd, buffer, ...rest) => {
  const done = rest.pop();
  promised.write(fd, buffer, ...rest).then((written) => done(null, written, buffer), (error) => done(error, 0, buffer));
};

export const exists = (path, done) => promised.access(path).then(() => done(true), () => done(false));
export const existsSync = (path) => {
  try {
    sync('access')(path);
    return true;
  } catch (error) {
    if (error.code === undefined) throw error;
    return false;
  }
};
const quiet = (work) => (path, options) => {
  try {
    return work(path, options);
  } catch (error) {
    if (error.code === 'ENOENT' && options?.throwIfNoEntry === false) return undefined;
    throw error;
  }
};
export const statSync = quiet(sync('stat'));
export const lstatSync = quiet(sync('lstat'));
export const fstatSync = sync('fstat');
export const statfsSync = sync('statfs');
export const accessSync = sync('access');
export const readdirSync = sync('readdir');
export const readFileSync = (target, options) => sync('readFile')(descriptor(target), options);
export const writeFileSync = sync('writeFile');
export const appendFileSync = sync('appendFile');
export const mkdirSync = sync('mkdir');
export const mkdtempSync = sync('mkdtemp');
export const rmSync = sync('rm');
export const rmdirSync = sync('rmdir');
export const unlinkSync = sync('unlink');
export const renameSync = sync('rename');
export const copyFileSync = sync('copyFile');
export const cpSync = sync('cp');
export const linkSync = sync('link');
export const symlinkSync = sync('symlink');
export const readlinkSync = sync('readlink');
export const realpathSync = sync('realpath');
realpathSync.native = realpathSync;
export const chmodSync = sync('chmod');
export const chownSync = sync('chown');
export const utimesSync = sync('utimes');
export const truncateSync = sync('truncate');
export const ftruncateSync = sync('ftruncate');
export const fsyncSync = sync('fsync');
export const fdatasyncSync = sync('fdatasync');
export const openSync = sync('open');
export const closeSync = sync('close');
export const readSync = sync('read');
export const writeSync = sync('write');
callbacks.realpath.native = callbacks.realpath;

export const watch = () => Object.assign(new EventEmitter(), { close() {}, ref() {}, unref() {} });
export const watchFile = () => Object.assign(new EventEmitter(), { ref() {}, unref() {} });
export const unwatchFile = () => {};

export const { stat, lstat, fstat, statfs, access, readdir, readFile, writeFile, appendFile, mkdir, mkdtemp, rm, rmdir, unlink, rename, copyFile, cp, link, symlink, readlink, realpath, chmod, lchmod, fchmod, chown, lchown, fchown, utimes, lutimes, futimes, truncate, ftruncate, fsync, fdatasync, open, close, read, write } = callbacks;

export default { ...callbacks, constants, promises, Stats, Dirent, createReadStream, createWriteStream, exists, existsSync, statSync, lstatSync, fstatSync, statfsSync, accessSync, readdirSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, mkdtempSync, rmSync, rmdirSync, unlinkSync, renameSync, copyFileSync, cpSync, linkSync, symlinkSync, readlinkSync, realpathSync, chmodSync, chownSync, utimesSync, truncateSync, ftruncateSync, fsyncSync, fdatasyncSync, openSync, closeSync, readSync, writeSync, watch, watchFile, unwatchFile, F_OK, R_OK, W_OK, X_OK };
export { F_OK, R_OK, W_OK, X_OK, failure };

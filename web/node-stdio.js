import { builtinModules } from './engine/index.js';
import { decodeBytes } from './byte-text.js';
import { stdinBytes } from './shell-bytes.js';

const STD_PATHS = { '/dev/stdin': 0, '/dev/stdout': 1, '/dev/stderr': 2, '/dev/fd/0': 0, '/dev/fd/1': 1, '/dev/fd/2': 2, '/proc/self/fd/0': 0, '/proc/self/fd/1': 1, '/proc/self/fd/2': 2 };

const no = () => false;

const pipeStat = () => {
  const now = new Date();
  return { dev: 0, ino: 0, mode: 0o10600, nlink: 1, uid: 0, gid: 0, rdev: 0, size: 0, blksize: 4096, blocks: 0, atimeMs: now.getTime(), mtimeMs: now.getTime(), ctimeMs: now.getTime(), birthtimeMs: now.getTime(), atime: now, mtime: now, ctime: now, birthtime: now, isFile: no, isDirectory: no, isSymbolicLink: no, isBlockDevice: no, isCharacterDevice: no, isSocket: no, isFIFO: () => true };
};

const descriptorOf = (where) => (where === 0 || where === 1 || where === 2 ? where : typeof where === 'string' && Object.hasOwn(STD_PATHS, where) ? STD_PATHS[where] : null);
const encodingOf = (options) => (typeof options === 'string' ? options : options?.encoding) ?? null;
const isUtf8 = (encoding) => !encoding || /^(utf-?8|buffer)$/i.test(encoding);
const viewOf = (data) => globalThis.Buffer.from(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength ?? data.length);

export const outputText = (data, encoding) => {
  if (typeof data !== 'string') return decodeBytes(viewOf(data));
  return isUtf8(encoding) ? data.toWellFormed() : decodeBytes(globalThis.Buffer.from(data, encoding));
};

const inputOf = (raw) => {
  let bytes = null;
  let consumed = 0;
  return {
    take: (count = Infinity) => {
      bytes ??= globalThis.Buffer.from(stdinBytes(typeof raw === 'function' ? raw() ?? '' : raw));
      const chunk = globalThis.Buffer.from(bytes.subarray(consumed, consumed + count));
      consumed += chunk.length;
      return chunk;
    },
  };
};

const CHUNK = 65536;

const readerOf = (input) => {
  const { Readable } = builtinModules.stream;
  const stream = new Readable({
    highWaterMark: CHUNK,
    read() {
      const chunk = input.take(CHUNK);
      this.push(chunk.length > 0 ? chunk : null);
    },
  });
  return Object.assign(stream, { fd: 0 });
};

const writerOf = (fd, write) => {
  const { Writable } = builtinModules.stream;
  const stream = new Writable({
    decodeStrings: false,
    autoDestroy: false,
    emitClose: false,
    write(chunk, encoding, done) {
      write(outputText(chunk, typeof chunk === 'string' ? encoding : null));
      done();
    },
  });
  return Object.assign(stream, { fd, _type: 'pipe', _isStdio: true, [Symbol.for('thebird.stdio')]: true });
};

export const consoleWriter = (proc, { out, err }) => {
  const own = { stdout: proc.stdout.write, stderr: proc.stderr.write };
  return (name, line) => {
    if (proc[name].write !== own[name]) proc[name].write(line);
    else (name === 'stdout' ? out : err)(line.toWellFormed());
  };
};

export const installStdio = (proc, fsShim, { stdin, out, err }) => {
  const input = inputOf(stdin);
  Object.assign(proc, { stdin: readerOf(input), stdout: writerOf(1, out), stderr: writerOf(2, err) });
  const emit = (fd, data, encoding) => {
    (fd === 1 ? out : err)(outputText(data, encoding));
    return typeof data === 'string' ? globalThis.Buffer.byteLength(data, encoding ?? 'utf8') : viewOf(data).byteLength;
  };
  const { openSync, closeSync, fstatSync, existsSync, readSync, writeSync, readFileSync, writeFileSync, appendFileSync } = fsShim;
  fsShim.openSync = (path, ...rest) => descriptorOf(String(path)) ?? openSync.call(fsShim, path, ...rest);
  fsShim.closeSync = (fd) => (descriptorOf(fd) === null ? closeSync.call(fsShim, fd) : undefined);
  fsShim.fstatSync = (fd, options) => (descriptorOf(fd) === null ? fstatSync.call(fsShim, fd, options) : pipeStat());
  fsShim.existsSync = (path) => (typeof path === 'string' && descriptorOf(path) !== null) || existsSync.call(fsShim, path);
  fsShim.readFileSync = (target, options) => {
    if (descriptorOf(target) !== 0) return readFileSync.call(fsShim, target, options);
    const encoding = encodingOf(options);
    const bytes = input.take();
    return encoding && encoding !== 'buffer' ? bytes.toString(encoding) : bytes;
  };
  const { readFile, promises } = fsShim;
  fsShim.readFile = (target, options, done) => {
    if (descriptorOf(target) !== 0) return readFile.call(fsShim, target, options, done);
    const data = fsShim.readFileSync(target, typeof options === 'function' ? null : options);
    globalThis.setImmediate(typeof options === 'function' ? options : done, null, data);
    return undefined;
  };
  const readFileLater = promises?.readFile;
  if (readFileLater) promises.readFile = async (target, options) => (descriptorOf(target) === 0 ? fsShim.readFileSync(target, options) : readFileLater.call(promises, target, options));
  fsShim.readSync = (fd, buffer, offset, length, position) => {
    if (fd !== 0) return readSync.call(fsShim, fd, buffer, offset, length, position);
    if (offset !== null && typeof offset === 'object') ({ offset, length } = offset);
    const start = offset ?? 0;
    const chunk = input.take(Math.max(0, length ?? buffer.byteLength - start));
    new Uint8Array(buffer.buffer ?? buffer, buffer.byteOffset ?? 0, buffer.byteLength).set(chunk, start);
    return chunk.length;
  };
  fsShim.writeSync = (fd, data, offset, length, position) => {
    if (fd !== 1 && fd !== 2) return writeSync.call(fsShim, fd, data, offset, length, position);
    if (typeof data === 'string') return emit(fd, data, typeof length === 'string' ? length : typeof position === 'string' ? position : undefined);
    const from = offset ?? 0;
    return emit(fd, viewOf(data).subarray(from, from + (length ?? data.byteLength - from)));
  };
  for (const [name, write] of [['writeFileSync', writeFileSync], ['appendFileSync', appendFileSync]]) {
    fsShim[name] = (where, data, options) => {
      const fd = descriptorOf(where);
      if (fd !== 1 && fd !== 2) return write.call(fsShim, where, data, options);
      emit(fd, data, encodingOf(options) ?? undefined);
      return undefined;
    };
  }
};

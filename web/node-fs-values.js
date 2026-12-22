import { argTypeError, argValueError, codedError, integerArg, rangeError } from './node-errors.js';

export const FS_CONSTANTS = { UV_FS_SYMLINK_DIR: 1, UV_FS_SYMLINK_JUNCTION: 2, O_RDONLY: 0, O_WRONLY: 1, O_RDWR: 2, UV_DIRENT_UNKNOWN: 0, UV_DIRENT_FILE: 1, UV_DIRENT_DIR: 2, UV_DIRENT_LINK: 3, UV_DIRENT_FIFO: 4, UV_DIRENT_SOCKET: 5, UV_DIRENT_CHAR: 6, UV_DIRENT_BLOCK: 7, S_IFMT: 61440, S_IFREG: 32768, S_IFDIR: 16384, S_IFCHR: 8192, S_IFBLK: 24576, S_IFIFO: 4096, S_IFLNK: 40960, S_IFSOCK: 49152, O_CREAT: 64, O_EXCL: 128, UV_FS_O_FILEMAP: 0, UV_FS_O_TEMPORARY: 0, UV_FS_O_SHORT_LIVED: 0, UV_FS_O_SEQUENTIAL: 0, UV_FS_O_RANDOM: 0, O_NOCTTY: 256, O_TRUNC: 512, O_APPEND: 1024, O_DIRECTORY: 65536, O_NOATIME: 262144, O_NOFOLLOW: 131072, O_SYNC: 1052672, O_DSYNC: 4096, O_DIRECT: 16384, O_NONBLOCK: 2048, S_IRWXU: 448, S_IRUSR: 256, S_IWUSR: 128, S_IXUSR: 64, S_IRWXG: 56, S_IRGRP: 32, S_IWGRP: 16, S_IXGRP: 8, S_IRWXO: 7, S_IROTH: 4, S_IWOTH: 2, S_IXOTH: 1, F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1, UV_FS_COPYFILE_EXCL: 1, COPYFILE_EXCL: 1, UV_FS_COPYFILE_FICLONE: 2, COPYFILE_FICLONE: 2, UV_FS_COPYFILE_FICLONE_FORCE: 4, COPYFILE_FICLONE_FORCE: 4 };

const ERRORS = {
  EPERM: [1, 'operation not permitted'],
  ENOENT: [2, 'no such file or directory'],
  EBADF: [9, 'bad file descriptor'],
  EAGAIN: [11, 'resource temporarily unavailable'],
  EACCES: [13, 'permission denied'],
  EBUSY: [16, 'resource busy or locked'],
  EEXIST: [17, 'file already exists'],
  ENOTDIR: [20, 'not a directory'],
  EISDIR: [21, 'illegal operation on a directory'],
  EINVAL: [22, 'invalid argument'],
  ENAMETOOLONG: [36, 'name too long'],
  ENOTEMPTY: [39, 'directory not empty'],
  ELOOP: [40, 'too many symbolic links encountered'],
};

export const fsError = (code, syscall, path, dest) => {
  const [errno, text] = ERRORS[code];
  const error = new Error(`${code}: ${text}, ${syscall}${path === undefined ? '' : ` '${path}'`}${dest === undefined ? '' : ` -> '${dest}'`}`);
  Object.assign(error, { errno: -errno, code, syscall });
  if (path !== undefined) error.path = path;
  if (dest !== undefined) error.dest = dest;
  return error;
};

export const systemError = (code, prefix, info) => {
  const error = new Error(`${prefix}: ${info.syscall} returned ${info.code} (${info.message}) ${info.path}`);
  Object.defineProperty(error, 'name', { value: 'SystemError', configurable: true, writable: true });
  return Object.assign(error, { code, info, errno: info.errno, syscall: info.syscall, path: info.path });
};

export const attempt = (syscall, path, work, dest) => {
  try {
    return work();
  } catch (error) {
    throw typeof error?.code === 'string' && Object.hasOwn(ERRORS, error.code) ? fsError(error.code, syscall, path, dest) : error;
  }
};

const FILE_TYPES = { [FS_CONSTANTS.S_IFREG]: 1, [FS_CONSTANTS.S_IFDIR]: 2, [FS_CONSTANTS.S_IFLNK]: 3, [FS_CONSTANTS.S_IFCHR]: 6 };

export const direntType = (mode) => FILE_TYPES[mode & FS_CONSTANTS.S_IFMT] ?? 0;

const TYPE = Symbol('type');

export class Dirent {
  constructor(name, path, type) {
    this.name = name;
    this.parentPath = path;
    this[TYPE] = type;
  }
}

const DIRENT_CHECKS = { isDirectory: 'UV_DIRENT_DIR', isFile: 'UV_DIRENT_FILE', isBlockDevice: 'UV_DIRENT_BLOCK', isCharacterDevice: 'UV_DIRENT_CHAR', isSymbolicLink: 'UV_DIRENT_LINK', isFIFO: 'UV_DIRENT_FIFO', isSocket: 'UV_DIRENT_SOCKET' };
const STAT_CHECKS = { isDirectory: 'S_IFDIR', isFile: 'S_IFREG', isBlockDevice: 'S_IFBLK', isCharacterDevice: 'S_IFCHR', isSymbolicLink: 'S_IFLNK', isFIFO: 'S_IFIFO', isSocket: 'S_IFSOCK' };

const addChecks = (target, checks, test) => {
  for (const [name, constant] of Object.entries(checks)) {
    const check = { [name]() { return test(this, FS_CONSTANTS[constant]); } }[name];
    Object.defineProperty(target, name, { value: check, writable: true, configurable: true });
  }
};

addChecks(Dirent.prototype, DIRENT_CHECKS, (entry, type) => entry[TYPE] === type);

class StatsBase {}

addChecks(StatsBase.prototype, STAT_CHECKS, (stats, type) => (Number(stats.mode) & FS_CONSTANTS.S_IFMT) === type);

for (const name of ['atime', 'mtime', 'ctime', 'birthtime']) {
  Object.defineProperty(StatsBase.prototype, name, {
    enumerable: true,
    configurable: true,
    get() {
      const value = new Date(Math.round(Number(this[`${name}Ms`])));
      this[name] = value;
      return value;
    },
    set(value) {
      Object.defineProperty(this, name, { value, enumerable: true, configurable: true, writable: true });
    },
  });
}

const BLOCK = 4096;
const TIMES = ['atimeMs', 'mtimeMs', 'ctimeMs', 'birthtimeMs'];

const fieldsOf = (info) => {
  const size = info.size;
  return {
    dev: info.dev,
    mode: info.mode,
    nlink: info.nlink,
    uid: info.uid,
    gid: info.gid,
    rdev: info.rdev ?? 0,
    blksize: BLOCK,
    ino: info.ino,
    size,
    blocks: (info.mode & FS_CONSTANTS.S_IFMT) === FS_CONSTANTS.S_IFLNK ? 0 : Math.ceil(size / BLOCK) * (BLOCK / 512),
    atimeMs: info.atimeMs,
    mtimeMs: info.mtimeMs,
    ctimeMs: info.ctimeMs,
    birthtimeMs: Math.min(info.mtimeMs, info.ctimeMs),
  };
};

export class Stats extends StatsBase {
  constructor(info) {
    super();
    if (info) Object.assign(this, fieldsOf(info));
  }
}

export class BigIntStats extends StatsBase {
  constructor(info) {
    super();
    const fields = fieldsOf(info);
    for (const [name, value] of Object.entries(fields)) this[name] = BigInt(Math.floor(value));
    for (const name of TIMES) this[name.replace('Ms', 'Ns')] = BigInt(Math.floor(fields[name] * 1000)) * 1000n;
  }
}

export class StatFs {
  constructor(info) {
    Object.assign(this, info);
  }
}

const O = FS_CONSTANTS;
const CREATE = O.O_CREAT | O.O_TRUNC | O.O_WRONLY;
const APPEND = O.O_CREAT | O.O_APPEND | O.O_WRONLY;
const PLUS = (flags) => (flags & ~3) | O.O_RDWR;
const FLAG_WORDS = {
  r: O.O_RDONLY, rs: O.O_RDONLY, sr: O.O_RDONLY,
  'r+': O.O_RDWR, 'rs+': O.O_RDWR, 'sr+': O.O_RDWR,
  w: CREATE, wx: CREATE | O.O_EXCL, xw: CREATE | O.O_EXCL,
  'w+': PLUS(CREATE), 'wx+': PLUS(CREATE) | O.O_EXCL, 'xw+': PLUS(CREATE) | O.O_EXCL,
  a: APPEND, ax: APPEND | O.O_EXCL, xa: APPEND | O.O_EXCL, as: APPEND, sa: APPEND,
  'a+': PLUS(APPEND), 'ax+': PLUS(APPEND) | O.O_EXCL, 'xa+': PLUS(APPEND) | O.O_EXCL, 'as+': PLUS(APPEND), 'sa+': PLUS(APPEND),
};

export const flagsOf = (value, name = 'flags') => {
  const flags = value === null || value === undefined ? O.O_RDONLY : typeof value === 'number' ? integerArg(value, name, -(2 ** 31), 2 ** 31 - 1) : typeof value === 'string' && Object.hasOwn(FLAG_WORDS, value) ? FLAG_WORDS[value] : null;
  if (flags === null) throw argValueError(name, value);
  const access = flags & 3;
  const has = (bit) => (flags & bit) !== 0;
  return { read: access !== O.O_WRONLY, write: access !== O.O_RDONLY, append: has(O.O_APPEND), create: has(O.O_CREAT), exclusive: has(O.O_EXCL), truncate: has(O.O_TRUNC), directory: has(O.O_DIRECTORY), nofollow: has(O.O_NOFOLLOW) };
};

export const modeOf = (value, name, fallback) => {
  const given = value ?? fallback;
  if (typeof given === 'string') {
    if (!/^[0-7]+$/.test(given)) throw argValueError(name, given, 'must be a 32-bit unsigned integer or an octal string');
    return parseInt(given, 8);
  }
  return integerArg(given, name, 0, 2 ** 32 - 1);
};

export const checkEncoding = (encoding) => {
  if (encoding && encoding !== 'buffer' && !globalThis.Buffer.isEncoding(encoding)) throw argValueError('encoding', encoding, 'is invalid encoding');
  return encoding;
};

export const optionsOf = (options, defaults = {}) => {
  if (options === null || options === undefined || typeof options === 'function') return defaults;
  if (typeof options === 'string') {
    checkEncoding(options);
    return { ...defaults, encoding: options };
  }
  if (typeof options !== 'object') throw argTypeError('options', 'one of type string or object', options);
  checkEncoding(options.encoding);
  return { ...defaults, ...options };
};

export const accessMode = (value, fallback = 0) => {
  const mode = value ?? fallback;
  if (typeof mode !== 'number') throw argTypeError('mode', 'of type number', mode);
  if (mode < 0 || mode > 7) throw codedError(RangeError, 'ERR_OUT_OF_RANGE', 'mode is out of range: >= 0 && <= 7');
  return mode;
};

export const unixSeconds = (value, name = 'time') => {
  if (typeof value === 'string' && +value == value) return +value;
  if (Number.isFinite(value)) return value < 0 ? Date.now() / 1000 : value;
  if (value instanceof Date || Object.prototype.toString.call(value) === '[object Date]') return value.getTime() / 1000;
  throw argTypeError(name, 'an instance of Date or an Time in seconds', value);
};

const checkSpan = (offset, length, size, writing) => {
  if (offset < 0) throw rangeError('offset', '>= 0', offset);
  if (writing && offset > size) throw rangeError('offset', `<= ${size}`, offset);
  if (length < 0) throw rangeError('length', '>= 0', length);
  if (offset + length > size) throw rangeError('length', `<= ${size - offset}`, length);
};

export const spanOf = (buffer, offset, length, position, writing) => {
  if (offset !== null && typeof offset === 'object') ({ offset = 0, length = buffer.byteLength - offset, position = null } = offset);
  const from = offset === null || offset === undefined ? 0 : integerArg(offset, 'offset', writing ? 0 : undefined);
  const count = typeof length === 'number' ? Math.trunc(length) : buffer.byteLength - from;
  if (count === 0 && from <= buffer.byteLength) return { from, count, at: null };
  if (!writing && buffer.byteLength === 0) throw argValueError('buffer', buffer, 'is empty and cannot be written');
  checkSpan(from, count, buffer.byteLength, writing);
  const at = typeof position === 'number' || typeof position === 'bigint' ? Number(position) : -1;
  return { from, count, at: at < 0 ? null : at };
};

import { posix } from 'gm-lib';
import * as store from './shims/fs.js';
import { decodeBytes, encodeText } from './byte-text.js';
import { argTypeError, argValueError, booleanArg, codedError, integerArg } from './node-errors.js';
import { systemBytes, systemEntry, systemSize } from './system-paths.js';
import { accessMode, attempt, BigIntStats, Dirent, direntType, flagsOf, FS_CONSTANTS, fsError, modeOf, optionsOf, spanOf, StatFs, Stats, systemError, unixSeconds } from './node-fs-values.js';

const PATH_KINDS = 'of type string or an instance of Buffer or URL';
const DATA_KINDS = 'of type string or an instance of Buffer, TypedArray, or DataView';
const QUIET = { throwIfNoEntry: false };
const MAX_ID = 2 ** 32 - 1;
const MAX_FD = 2 ** 31 - 1;
const DISK_BLOCKS = 2 ** 20;

const refuse = (code) => {
  throw Object.assign(new Error(code), { code });
};
const isUrl = (value) => Boolean(value?.href && value.protocol && value.auth === undefined && value.path === undefined);
const urlPath = (url) => {
  if (url.protocol !== 'file:') throw codedError(TypeError, 'ERR_INVALID_URL_SCHEME', 'The URL must be of scheme file');
  if (url.hostname) throw codedError(TypeError, 'ERR_INVALID_FILE_URL_HOST', 'File URL host must be "localhost" or empty on linux');
  if (/%2f/i.test(url.pathname)) throw codedError(TypeError, 'ERR_INVALID_FILE_URL_PATH', 'File URL path must not include encoded / characters', { input: url.href });
  return decodeURIComponent(url.pathname);
};

export const pathName = (value, name = 'path') => {
  const path = typeof value === 'string' ? value : isUrl(value) ? urlPath(value) : value instanceof Uint8Array ? decodeBytes(value) : null;
  if (path === null) throw argTypeError(name, PATH_KINDS, value);
  if (path.includes('\0')) throw argValueError(name, path, 'must be a string, Uint8Array, or URL without null bytes');
  return path;
};

const nodeBuffer = (bytes) => globalThis.Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const shown = (text, encoding) => {
  if (!encoding || /^utf-?8$/i.test(encoding)) return text;
  const bytes = nodeBuffer(encodeText(text));
  return encoding === 'buffer' ? bytes : bytes.toString(encoding);
};
const bytesFrom = (data, encoding, name) => {
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data !== 'string') throw argTypeError(name, DATA_KINDS, data);
  return globalThis.Buffer.from(data, encoding || 'utf8');
};
const checkFd = (fd) => integerArg(fd, 'fd', 0, MAX_FD);
const checkOption = (options, name) => {
  if (options[name] !== undefined) booleanArg(options[name], `options.${name}`);
  return options[name] === true;
};

export const createNodeFs = ({ cwd, stopped = () => false, commands = () => [] }) => {
  const system = new Map();
  const held = new Set();
  const made = (target) => systemEntry(target, commands);

  const place = (path, follow = true) => {
    if (path === '') refuse('ENOENT');
    const target = store.pathFrom(cwd(), path);
    if (!path.endsWith('/') || target === '/') return target;
    const info = store.statSync(target, QUIET);
    if (info?.isFile()) refuse('ENOTDIR');
    return info && !follow ? store.realpathSync(target) : target;
  };

  const madeInfo = (entry) => {
    const type = { directory: FS_CONSTANTS.S_IFDIR | 0o755, device: FS_CONSTANTS.S_IFCHR | 0o666 }[entry.kind] ?? FS_CONSTANTS.S_IFREG | entry.mode;
    return { dev: 0, mode: type, nlink: 1, uid: 0, gid: 0, rdev: entry.kind === 'device' ? 259 : 0, ino: 0, size: systemSize(entry), atimeMs: 0, mtimeMs: 0, ctimeMs: 0 };
  };

  const infoAt = (target, follow = true) => {
    const read = follow ? store.statSync : store.lstatSync;
    const info = read(target, QUIET);
    const entry = info ? null : made(target);
    if (entry) return madeInfo(entry);
    const known = info ?? read(target);
    if (known.isDirectory()) return { ...known, size: 4096 };
    return known.isFile() && target.includes('/node_modules/.bin/') ? { ...known, mode: known.mode | 0o111 } : known;
  };
  const kindAt = (target, follow) => infoAt(target, follow).mode & FS_CONSTANTS.S_IFMT;
  const isDirectoryAt = (target) => {
    try {
      return kindAt(target) === FS_CONSTANTS.S_IFDIR;
    } catch {
      return false;
    }
  };
  const present = (target) => store.existsSync(target) || made(target) !== null;

  const statsWith = (syscall, follow) => (value, options) => {
    const path = pathName(value);
    try {
      return attempt(syscall, path, () => {
        const info = infoAt(place(path, follow), follow);
        return options?.bigint ? new BigIntStats(info) : new Stats(info);
      });
    } catch (error) {
      if (options?.throwIfNoEntry === false && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return undefined;
      throw error;
    }
  };
  const statSync = statsWith('stat', true);
  const lstatSync = statsWith('lstat', false);

  const keep = (fd) => {
    held.add(fd);
    return fd;
  };
  const openSystem = (entry) => {
    const fd = keep(store.openBytes(entry.kind === 'device' ? new Uint8Array(0) : systemBytes(entry)));
    system.set(fd, entry);
    return fd;
  };
  const openSync = (value, flags, mode) => {
    const path = pathName(value);
    const how = flagsOf(flags);
    const given = modeOf(mode, 'mode', 0o666);
    return attempt('open', path, () => {
      const target = place(path);
      if (how.nofollow && store.lstatSync(target, QUIET)?.isSymbolicLink()) refuse('ELOOP');
      const entry = store.existsSync(target) ? null : made(target);
      if (entry?.kind === 'directory' && how.write) refuse('EISDIR');
      if (entry?.kind === 'file' && how.write) refuse('EACCES');
      if (how.directory && !isDirectoryAt(target)) refuse(present(target) ? 'ENOTDIR' : 'ENOENT');
      if (entry && entry.kind !== 'directory') return openSystem(entry);
      if (stopped() && (how.write || how.create)) return openSystem(made('/dev/null'));
      return keep(store.openFile(target, { ...how, mode: given }));
    });
  };
  const closeSync = (fd) => {
    checkFd(fd);
    attempt('close', undefined, () => store.closeSync(fd));
    system.delete(fd);
    held.delete(fd);
  };
  const release = () => {
    for (const fd of [...held]) closeSync(fd);
  };

  const fstatSync = (fd, options) => {
    checkFd(fd);
    return attempt('fstat', undefined, () => {
      const path = store.pathOfFd(fd, 'fstat');
      const info = system.has(fd) ? madeInfo(system.get(fd)) : path === null ? store.fstatSync(fd) : infoAt(path);
      return options?.bigint ? new BigIntStats(info) : new Stats(info);
    });
  };

  const readSync = (fd, buffer, offset, length, position) => {
    checkFd(fd);
    if (!ArrayBuffer.isView(buffer)) throw argTypeError('buffer', 'an instance of Buffer, TypedArray, or DataView', buffer);
    const { from, count, at } = spanOf(buffer, offset, length, position, false);
    if (count === 0) return 0;
    const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    return attempt('read', undefined, () => {
      const entry = system.get(fd);
      return entry?.fill ? entry.fill(bytes.subarray(from, from + count)) : store.readSync(fd, bytes, from, count, at);
    });
  };
  const put = (fd, bytes, at) => attempt('write', undefined, () => {
    if (system.has(fd) || stopped()) return bytes.byteLength;
    return at === null ? store.writeSync(fd, bytes) : store.writeAtSync(fd, bytes, at);
  });
  const writeSync = (fd, data, offset, length, position) => {
    checkFd(fd);
    if (ArrayBuffer.isView(data)) {
      const { from, count, at } = spanOf(data, offset, length, position, true);
      return put(fd, bytesFrom(data).subarray(from, from + count), at);
    }
    return put(fd, bytesFrom(data, length, 'buffer'), typeof offset === 'number' && offset >= 0 ? offset : null);
  };
  const eachBuffer = (move) => (fd, buffers, position) => {
    if (!Array.isArray(buffers) || !buffers.every((one) => ArrayBuffer.isView(one))) throw argTypeError('buffers', 'an instance of ArrayBufferView[]', buffers);
    let total = 0;
    for (const buffer of buffers) {
      const count = move(fd, buffer, 0, buffer.byteLength, typeof position === 'number' ? position + total : null);
      total += count;
      if (count < buffer.byteLength) break;
    }
    return total;
  };

  const restOf = (fd) => {
    const parts = [];
    const chunk = new Uint8Array(65536);
    if (system.get(fd)?.fill) return nodeBuffer(systemBytes(system.get(fd)));
    for (let count = readSync(fd, chunk); count > 0; count = readSync(fd, chunk)) parts.push(chunk.slice(0, count));
    return globalThis.Buffer.concat(parts);
  };
  const wholeFile = (value, flag) => {
    const path = pathName(value);
    if (flag !== 'r') {
      const fd = openSync(value, flag);
      try {
        return restOf(fd);
      } finally {
        closeSync(fd);
      }
    }
    const bytes = attempt('open', path, () => {
      const target = place(path);
      const entry = store.existsSync(target) ? null : made(target);
      if (entry ? entry.kind === 'directory' : isDirectoryAt(target)) return null;
      return nodeBuffer(entry ? systemBytes(entry) : store.readFileSync(target));
    });
    if (bytes === null) throw fsError('EISDIR', 'read');
    return bytes;
  };
  const readFileSync = (target, options) => {
    const { encoding, flag } = optionsOf(options, { flag: 'r' });
    const bytes = typeof target === 'number' ? restOf(checkFd(target)) : wholeFile(target, flag);
    return encoding ? bytes.toString(encoding) : bytes;
  };
  const writing = (flag) => (target, data, options) => {
    const { encoding, mode, flag: chosen } = optionsOf(options, { encoding: 'utf8', mode: 0o666, flag });
    const bytes = bytesFrom(data, encoding, 'data');
    const fd = typeof target === 'number' ? checkFd(target) : openSync(target, chosen, mode);
    try {
      writeSync(fd, bytes, 0, bytes.byteLength, null);
    } finally {
      if (typeof target !== 'number') closeSync(fd);
    }
  };

  const change = (syscall, path, work, dest) => attempt(syscall, path, () => (stopped() ? undefined : work()), dest);

  const mkdirSync = (value, options) => {
    const settings = typeof options === 'object' && options !== null ? options : { mode: options };
    const path = pathName(value);
    const recursive = checkOption(settings, 'recursive');
    const mode = settings.mode === undefined || settings.mode === null ? undefined : modeOf(settings.mode, 'mode');
    return change('mkdir', path, () => {
      if (path === '') refuse('ENOENT');
      const target = store.pathFrom(cwd(), path);
      const first = store.mkdirSync(target, { recursive, mode });
      if (first === undefined) return undefined;
      let made = path.replace(/(.)\/+$/, '$1');
      for (let at = target; at !== first && at !== '/'; at = posix.dirname(at)) made = posix.dirname(made);
      return made;
    });
  };

  const namesAt = (target) => {
    const entry = made(target);
    const names = store.statSync(target, QUIET) || !entry ? store.readdirSync(target) : [];
    return [...new Set([...names, ...(entry?.names ?? [])])];
  };
  const inFolder = (folder, name) => (folder === '/' ? `/${name}` : `${folder}/${name}`);
  const typeAt = (target) => {
    try {
      return direntType(infoAt(target, false).mode);
    } catch {
      return 0;
    }
  };
  const listing = (path, target, { recursive, withFileTypes, encoding }) => {
    const out = [];
    const queue = [{ path, target, prefix: '', seen: [] }];
    for (const folder of queue) {
      for (const name of namesAt(folder.target)) {
        const full = inFolder(folder.target, name);
        out.push(withFileTypes ? new Dirent(shown(name, encoding), folder.path, typeAt(full)) : shown(folder.prefix + name, encoding));
        if (!recursive || !isDirectoryAt(full)) continue;
        const real = store.existsSync(full) ? store.realpathSync(full) : full;
        const seen = [...folder.seen, store.existsSync(folder.target) ? store.realpathSync(folder.target) : folder.target];
        if (!seen.includes(real)) queue.push({ path: posix.join(folder.path, name), target: full, prefix: `${folder.prefix}${name}/`, seen });
      }
    }
    return out;
  };
  const listed = (syscall, named) => (value, options) => {
    const path = pathName(value);
    const settings = optionsOf(options);
    checkOption(settings, 'recursive');
    return attempt(syscall, named ? path : undefined, () => listing(path, place(path), settings));
  };

  const rmSync = (value, options) => {
    const path = pathName(value);
    if (options !== undefined && (options === null || typeof options !== 'object')) throw argTypeError('options', 'of type object', options);
    const settings = options ?? {};
    const force = checkOption(settings, 'force');
    const recursive = checkOption(settings, 'recursive');
    const stats = lstatSync(path, { throwIfNoEntry: !force });
    if (!stats) return;
    if (stats.isDirectory() && !recursive) throw systemError('ERR_FS_EISDIR', 'Path is a directory', { code: 'EISDIR', message: 'is a directory', path, syscall: 'rm', errno: 21 });
    change('rm', path, () => {
      const target = place(path, false);
      if (target === '/') refuse('EBUSY');
      if (!store.lstatSync(target, QUIET)) refuse('EACCES');
      store.rmSync(target, { recursive: true, force });
    });
  };
  const rmdirSync = (value, options) => {
    const path = pathName(value);
    if (options?.recursive) {
      if (lstatSync(path).isDirectory()) return rmSync(path, { recursive: true });
    }
    return change('rmdir', path, () => store.rmdirSync(place(path, false)));
  };

  const realpathSync = (value, options) => {
    const path = pathName(value);
    const { encoding } = optionsOf(options);
    const target = posix.resolve(cwd(), path);
    try {
      return shown(store.existsSync(target) || !made(target) ? store.realpathSync(target) : target, encoding);
    } catch (error) {
      let missing = '';
      for (const part of target.split('/').filter(Boolean)) {
        missing += `/${part}`;
        if (!store.lstatSync(missing, QUIET)) throw attempt('lstat', missing, () => { throw error; });
      }
      return attempt('stat', target, () => { throw error; });
    }
  };
  realpathSync.native = (value, options) => {
    const path = pathName(value);
    const { encoding } = optionsOf(options);
    return shown(attempt('realpath', path, () => {
      const target = place(path);
      return store.existsSync(target) || !made(target) ? store.realpathSync(target) : target;
    }), encoding);
  };

  const accessSync = (value, mode) => {
    const path = pathName(value);
    const wanted = accessMode(mode);
    attempt('access', path, () => {
      const target = place(path);
      const info = infoAt(target);
      if (wanted & FS_CONSTANTS.X_OK && !(info.mode & 0o111)) refuse('EACCES');
      if (wanted & FS_CONSTANTS.W_OK && !store.existsSync(target) && made(target)?.kind !== 'device') refuse('EACCES');
    });
  };

  const copyFileSync = (source, destination, mode) => {
    const from = pathName(source, 'src');
    const to = pathName(destination, 'dest');
    const exclusive = (accessMode(mode) & FS_CONSTANTS.COPYFILE_EXCL) !== 0;
    change('copyfile', from, () => {
      const target = place(from);
      const goal = place(to);
      const info = infoAt(target);
      if ((info.mode & FS_CONSTANTS.S_IFMT) === FS_CONSTANTS.S_IFDIR) refuse('EISDIR');
      const entry = store.existsSync(target) ? null : made(target);
      if (exclusive && present(goal)) refuse('EEXIST');
      if (!store.existsSync(goal) && made(goal)?.kind === 'device') return;
      if (store.existsSync(goal) && !entry && store.realpathSync(goal) === store.realpathSync(target)) return;
      store.writeFileSync(goal, entry ? systemBytes(entry) : store.readFileSync(target));
      store.setAttrSync(goal, true, 'mode', info.mode & 0o7777);
    }, to);
  };
  const renameSync = (oldPath, newPath) => {
    const from = pathName(oldPath, 'oldPath');
    const to = pathName(newPath, 'newPath');
    change('rename', from, () => store.renameSync(place(from, false), place(to, false)), to);
  };
  const linkSync = (existing, path) => {
    const from = pathName(existing, 'existingPath');
    const to = pathName(path, 'newPath');
    change('link', from, () => store.linkSync(place(from, false), place(to, false)), to);
  };
  const symlinkSync = (target, path, type) => {
    if (![undefined, null, 'dir', 'file', 'junction'].includes(type)) throw argValueError('type', type, "must be one of: 'dir', 'file', 'junction', null, undefined");
    const from = pathName(target, 'target');
    const to = pathName(path);
    change('symlink', from, () => store.symlinkSync(from, place(to, false)), to);
  };
  const readlinkSync = (value, options) => {
    const path = pathName(value);
    const { encoding } = optionsOf(options);
    return shown(attempt('readlink', path, () => store.readlinkSync(place(path, false))), encoding);
  };
  const unlinkSync = (value) => {
    const path = pathName(value);
    change('unlink', path, () => store.unlinkSync(place(path, false)));
  };

  const setAt = (syscall, follow, fieldsOf) => (value, ...given) => {
    const path = pathName(value);
    const fields = fieldsOf(...given);
    change(syscall, path, () => {
      const target = place(path, follow);
      infoAt(target, follow);
      for (const [name, one] of fields) store.setAttrSync(target, follow, name, one);
    });
  };
  const setOf = (syscall, fieldsOf) => (fd, ...given) => {
    checkFd(fd);
    const fields = fieldsOf(...given);
    change(syscall, undefined, () => {
      const path = store.pathOfFd(fd, syscall);
      if (path !== null) for (const [name, one] of fields) store.setAttrSync(path, true, name, one);
    });
  };
  const modeFields = (mode) => [['mode', modeOf(mode, 'mode')]];
  const ownerFields = (uid, gid) => [['uid', integerArg(uid, 'uid', -1, MAX_ID)], ['gid', integerArg(gid, 'gid', -1, MAX_ID)]].filter(([, id]) => id !== -1);
  const timeFields = (atime, mtime) => [['atime', unixSeconds(atime) * 1000], ['mtime', unixSeconds(mtime) * 1000]];

  const ftruncateSync = (fd, length = 0) => {
    checkFd(fd);
    const size = Math.max(0, integerArg(length ?? 0, 'len'));
    change('ftruncate', undefined, () => store.truncateSync(fd, size));
  };
  const truncateSync = (path, length) => {
    const size = Math.max(0, integerArg(length ?? 0, 'len'));
    const fd = openSync(path, 'r+');
    try {
      ftruncateSync(fd, size);
    } finally {
      closeSync(fd);
    }
  };
  const syncWith = (syscall) => (fd) => {
    checkFd(fd);
    attempt(syscall, undefined, () => store.pathOfFd(fd, syscall));
  };

  const mkdtempSync = (prefix, options) => {
    const start = pathName(prefix, 'prefix');
    const { encoding } = optionsOf(options);
    const path = start + store.randomName(6);
    change('mkdtemp', `${start}XXXXXX`, () => store.mkdirSync(place(path), { mode: 0o700 }));
    return shown(path, encoding);
  };
  const mkdtempDisposableSync = (prefix, options) => {
    const path = mkdtempSync(prefix, options);
    const full = store.pathFrom(cwd(), pathName(path));
    const remove = () => rmSync(full, { recursive: true, force: true });
    return { path, remove, [Symbol.dispose]: remove };
  };

  const statfsSync = (value, options) => {
    const path = pathName(value);
    attempt('statfs', path, () => infoAt(place(path)));
    const info = { type: 0xef53, bsize: 4096, frsize: 4096, blocks: DISK_BLOCKS, bfree: DISK_BLOCKS / 2, bavail: DISK_BLOCKS / 2, files: DISK_BLOCKS, ffree: DISK_BLOCKS / 2 };
    return new StatFs(options?.bigint ? Object.fromEntries(Object.entries(info).map(([name, one]) => [name, BigInt(one)])) : info);
  };

  const existsSync = (value) => {
    try {
      return present(place(pathName(value)));
    } catch {
      return false;
    }
  };

  return {
    release,
    entriesOf: listed('opendir', false),
    where: (value) => store.pathFrom(cwd(), pathName(value)),
    sync: {
      accessSync,
      appendFileSync: writing('a'),
      chmodSync: setAt('chmod', true, modeFields),
      chownSync: setAt('chown', true, ownerFields),
      closeSync,
      copyFileSync,
      existsSync,
      fchmodSync: setOf('fchmod', modeFields),
      fchownSync: setOf('fchown', ownerFields),
      fdatasyncSync: syncWith('fdatasync'),
      fstatSync,
      fsyncSync: syncWith('fsync'),
      ftruncateSync,
      futimesSync: setOf('futime', timeFields),
      lchownSync: setAt('lchown', false, ownerFields),
      linkSync,
      lstatSync,
      lutimesSync: setAt('lutime', false, timeFields),
      mkdirSync,
      mkdtempDisposableSync,
      mkdtempSync,
      openSync,
      readFileSync,
      readSync,
      readdirSync: listed('scandir', true),
      readlinkSync,
      readvSync: eachBuffer(readSync),
      realpathSync,
      renameSync,
      rmSync,
      rmdirSync,
      statSync,
      statfsSync,
      symlinkSync,
      truncateSync,
      unlinkSync,
      utimesSync: setAt('utime', true, timeFields),
      writeFileSync: writing('w'),
      writeSync,
      writevSync: eachBuffer(writeSync),
    },
  };
};

import { VirtualFS, VirtualFSAdapter } from './engine/index.js';
import { encodedContent } from './engine/utils/binary-encoding.js';
import * as fs from './shims/fs.js';
import { ioCallback } from './node-activity.js';
import { installWatch } from './node-watch.js';
import { CALLBACK_SHAPES, installMoreFs, pathString } from './node-fs-more.js';
import { posix } from 'gm-lib';
import { decodeBytes, encodeText } from './byte-text.js';
import { SYSTEM_FILES } from './system-info.js';

const NO = () => false;

const statOf = (info) => (info === undefined ? undefined : {
  isBlockDevice: NO,
  isCharacterDevice: NO,
  isFIFO: NO,
  isSocket: NO,
  birthtime: info.ctime,
  birthtimeMs: info.ctimeMs,
  rdev: 0,
  blksize: 4096,
  blocks: Math.ceil((info.size ?? 0) / 512),
  ...info,
});

const callback = (work, done) => {
  let result;
  try {
    result = work();
  } catch (error) {
    ioCallback(() => done(error));
    return;
  }
  ioCallback(() => done(null, result));
};

const toMs = (value) => (value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : Number(value) * 1000);

const bytesOf = (data) => (typeof data === 'string' ? data : data instanceof Uint8Array ? data : new Uint8Array(data));

const DEV_NULL = '/dev/null';
const NO_TIME = new Date(0);
const devNullStat = () => statOf({
  dev: 0, ino: 0, mode: 0o20666, nlink: 1, uid: 0, gid: 0, size: 0, rdev: 259,
  atime: NO_TIME, mtime: NO_TIME, ctime: NO_TIME, atimeMs: 0, mtimeMs: 0, ctimeMs: 0,
  isFile: NO, isDirectory: NO, isSymbolicLink: NO, isCharacterDevice: () => true,
});

export class WorkspaceFS extends VirtualFS {
  existsSync(path) {
    return path === DEV_NULL || fs.existsSync(path);
  }

  statSync(path) {
    return path === DEV_NULL ? devNullStat() : statOf(fs.statSync(path));
  }

  lstatSync(path) {
    return path === DEV_NULL ? devNullStat() : statOf(fs.lstatSync(path));
  }

  readFileSync(path, encoding) {
    if (path === DEV_NULL) return encoding ? '' : new Uint8Array(0);
    const value = fs.readFileSync(path, encoding === 'utf-8' ? 'utf8' : encoding);
    return typeof value === 'string' ? value : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }

  writeFileSync(path, data) {
    if (path !== DEV_NULL) fs.writeFileSync(path, bytesOf(data));
  }

  mkdirSync(path, options) {
    fs.mkdirSync(path, options);
  }

  readdirSync(path) {
    return fs.readdirSync(path);
  }

  unlinkSync(path) {
    fs.unlinkSync(path);
  }

  rmdirSync(path) {
    fs.rmdirSync(path);
  }

  renameSync(from, to) {
    fs.renameSync(from, to);
  }

  copyFileSync(from, to) {
    fs.writeFileSync(to, fs.readFileSync(from));
  }

  realpathSync(path) {
    return fs.realpathSync(path);
  }

  accessSync(path) {
    fs.statSync(path);
  }

  symlinkSync(target, path) {
    fs.symlinkSync(target, path);
  }

  linkSync(existing, path) {
    fs.linkSync(existing, path);
  }

  readlinkSync(path) {
    return fs.readlinkSync(path);
  }

  chmodSync(path, mode) {
    fs.setAttrSync(path, true, 'mode', Number(mode));
  }

  utimesSync(path, atime, mtime) {
    fs.setAttrSync(path, true, 'atime', toMs(atime));
    fs.setAttrSync(path, true, 'mtime', toMs(mtime));
  }

  lutimesSync(path, atime, mtime) {
    fs.setAttrSync(path, false, 'atime', toMs(atime));
    fs.setAttrSync(path, false, 'mtime', toMs(mtime));
  }

  appendFileSync(path, data) {
    if (path !== DEV_NULL) fs.appendFileSync(path, bytesOf(data));
  }

  readFile(path, options, done) {
    const next = typeof options === 'function' ? options : done;
    const encoding = typeof options === 'string' ? options : typeof options === 'object' && options ? options.encoding : undefined;
    callback(() => this.readFileSync(path, encoding), next);
  }

  stat(path, done) {
    callback(() => this.statSync(path), done);
  }

  lstat(path, done) {
    callback(() => this.lstatSync(path), done);
  }

  readdir(path, options, done) {
    const next = typeof options === 'function' ? options : done;
    const typed = typeof options === 'object' && options?.withFileTypes;
    callback(() => (typed ? fs.readdirSync(path, { withFileTypes: true }) : fs.readdirSync(path)), next);
  }

  realpath(path, done) {
    callback(() => fs.realpathSync(path), done);
  }

  access(path, mode, done) {
    const next = typeof mode === 'function' ? mode : done;
    callback(() => this.accessSync(path), next);
  }

  watch() {
    const watcher = { close() {}, ref() { return watcher; }, unref() { return watcher; } };
    return watcher;
  }
}

const fsStat = (info, path) => ({
  isFile: info.isFile(),
  isDirectory: info.isDirectory(),
  isSymbolicLink: info.isSymbolicLink(),
  mode: info.isFile() && path.includes('/node_modules/.bin/') ? info.mode | 0o111 : info.mode & 0o7777,
  size: info.isDirectory() ? 4096 : info.size,
  mtime: info.mtime,
  atime: info.atime,
  ctime: info.ctime,
  uid: info.uid,
  gid: info.gid,
  dev: info.dev,
  ino: info.ino,
  nlink: info.nlink,
});

const DEVICE_BYTES = 1 << 20;
const randomBytes = (size) => {
  const bytes = new Uint8Array(size);
  for (let at = 0; at < size; at += 65536) crypto.getRandomValues(bytes.subarray(at, Math.min(size, at + 65536)));
  return bytes;
};
const DEVICES = new Map([
  ['/dev/null', () => new Uint8Array(0)],
  ['/dev/zero', () => new Uint8Array(DEVICE_BYTES)],
  ['/dev/urandom', () => randomBytes(DEVICE_BYTES)],
  ['/dev/random', () => randomBytes(DEVICE_BYTES)],
]);
export const isDevice = (path) => DEVICES.has(path);
const DEVICE_STAT = { isFile: false, isDirectory: false, isSymbolicLink: false, isCharacterDevice: true, mode: 0o666, size: 0, mtime: new Date(0) };
const COMMAND_DIRS = new Set(['/usr/bin', '/bin']);
const systemNames = (directory) => [...SYSTEM_FILES.keys()].filter((path) => posix.dirname(path) === directory).map((path) => posix.basename(path));
const SYNTHETIC_DIRS = new Map([['/', ['usr', 'bin', 'dev', 'etc', 'proc']], ['/etc', systemNames('/etc')], ['/proc', systemNames('/proc')], ['/usr', ['bin']], ['/dev', [...DEVICES.keys()].map((path) => posix.basename(path))]]);
const stubOf = (name) => `#!/bin/bash\n# Built-in command: ${name}\n`;
const directoryStat = { isFile: false, isDirectory: true, isSymbolicLink: false, mode: 0o755, size: 0, mtime: new Date(0) };
const commandStat = (name) => ({ isFile: true, isDirectory: false, isSymbolicLink: false, mode: 0o755, size: stubOf(name).length, mtime: new Date(0) });

const wellFormed = (content) => (typeof content === 'string' && !content.isWellFormed() ? encodeText(content) : content);

export class WorkspaceAdapter extends VirtualFSAdapter {
  constructor(vfs, commands = () => [], internal = []) {
    super(vfs);
    this.commands = commands;
    this.internal = internal;
  }

  synthetic(path) {
    const clean = posix.normalize(path).replace(/(.)\/$/, '$1');
    if (SYNTHETIC_DIRS.has(clean) || COMMAND_DIRS.has(clean)) return { directory: true, path: clean };
    if (SYSTEM_FILES.has(clean)) return { directory: false, text: SYSTEM_FILES.get(clean) };
    const name = posix.basename(clean);
    return COMMAND_DIRS.has(posix.dirname(clean)) && (this.commands().includes(name) || this.internal.includes(name)) ? { directory: false, name } : null;
  }

  entries(path) {
    const clean = posix.normalize(path).replace(/(.)\/$/, '$1');
    const added = COMMAND_DIRS.has(clean) ? this.commands() : SYNTHETIC_DIRS.get(clean);
    const real = added && !fs.statSync(clean, { throwIfNoEntry: false }) ? [] : fs.readdirSync(clean);
    return [...new Set([...real, ...(added ?? [])])];
  }

  async readFile(path, options) {
    const encoding = typeof options === 'string' ? options : options?.encoding ?? 'utf8';
    if (/^utf-?8$/i.test(encoding)) return decodeBytes(new Uint8Array(await this.readFileBuffer(path)));
    const entry = fs.statSync(path, { throwIfNoEntry: false }) ? null : this.synthetic(path);
    return entry && !entry.directory ? entry.text?.() ?? stubOf(entry.name) : super.readFile(path, options);
  }

  async readFileBuffer(path) {
    if (DEVICES.has(path)) return DEVICES.get(path)();
    const entry = fs.statSync(path, { throwIfNoEntry: false }) ? null : this.synthetic(path);
    return entry && !entry.directory ? new TextEncoder().encode(entry.text?.() ?? stubOf(entry.name)) : super.readFileBuffer(path);
  }

  async writeFile(path, content, options) {
    if (!DEVICES.has(path)) await super.writeFile(path, wellFormed(encodedContent(content, options)), options);
  }

  async exists(path) {
    return DEVICES.has(path) || (await super.exists(path).catch(() => false)) || this.synthetic(path) !== null;
  }

  async stat(path) {
    if (DEVICES.has(path)) return DEVICE_STAT;
    const real = fs.statSync(path, { throwIfNoEntry: false });
    if (real) return fsStat(real, path);
    const entry = this.synthetic(path);
    if (!entry) return fsStat(fs.statSync(path), path);
    if (entry.text) return { ...commandStat(''), mode: 0o444, size: path.startsWith('/proc/') ? 0 : new TextEncoder().encode(entry.text()).length };
    return entry.directory ? directoryStat : commandStat(entry.name);
  }

  async lstat(path) {
    const real = fs.lstatSync(path, { throwIfNoEntry: false });
    return real ? fsStat(real, path) : this.stat(path);
  }

  async rm(path, options) {
    const entry = fs.lstatSync(path, { throwIfNoEntry: false });
    if (!entry) {
      if (options?.force) return;
      throw Object.assign(new Error(`ENOENT: no such file or directory, rm '${path}'`), { code: 'ENOENT' });
    }
    if (entry.isDirectory() && !options?.recursive) fs.rmdirSync(path);
    else fs.rmSync(path, { recursive: true, force: options?.force });
  }

  async readdir(path) {
    return this.entries(path);
  }

  async readdirWithFileTypes(path) {
    return Promise.all(this.entries(path).map(async (name) => {
      const info = await this.lstat(`${path === '/' ? '' : path}/${name}`);
      return { name, isFile: info.isFile, isDirectory: info.isDirectory, isSymbolicLink: info.isSymbolicLink };
    }));
  }

  async appendFile(path, content, options) {
    if (!DEVICES.has(path)) fs.appendFileSync(path, bytesOf(wellFormed(encodedContent(content, options))));
  }

  async chmod(path, mode) {
    if (fs.setAttrSync(path, true, 'mode', mode) < 0) throw Object.assign(new Error(`ENOENT: no such file or directory, chmod '${path}'`), { code: 'ENOENT' });
  }

  async utimes(path, atime, mtime) {
    if (fs.setAttrSync(path, true, 'atime', atime.getTime()) < 0) throw Object.assign(new Error(`ENOENT: no such file or directory, utimes '${path}'`), { code: 'ENOENT' });
    fs.setAttrSync(path, true, 'mtime', mtime.getTime());
  }

  async lutimes(path, atime, mtime) {
    fs.setAttrSync(path, false, 'atime', atime.getTime());
    fs.setAttrSync(path, false, 'mtime', mtime.getTime());
  }

  async symlink(target, path) {
    fs.symlinkSync(target, path);
  }

  async link(existing, path) {
    fs.linkSync(existing, path);
  }

  async readlink(path) {
    return fs.readlinkSync(path);
  }

  async realpath(path) {
    return fs.realpathSync(path);
  }
}

const FD_BASED = new Set(['exists', 'open', 'close', 'read', 'write', 'fstat', 'ftruncate', 'fsync', 'fdatasync']);

export const extendFsShim = (shim, vfs, cwd) => {
  const where = (path) => posix.resolve(cwd(), pathString(path));
  const sync = {
    chmodSync: (path, mode) => vfs.chmodSync(where(path), typeof mode === 'string' ? parseInt(mode, 8) : mode),
    chownSync: () => undefined,
    lchownSync: () => undefined,
    utimesSync: (path, atime, mtime) => vfs.utimesSync(where(path), atime, mtime),
    lutimesSync: (path, atime, mtime) => vfs.lutimesSync(where(path), atime, mtime),
    symlinkSync: (target, path) => vfs.symlinkSync(target, where(path)),
    linkSync: (existing, path) => vfs.linkSync(where(existing), where(path)),
    readlinkSync: (path) => vfs.readlinkSync(where(path)),
    appendFileSync: (path, data) => vfs.appendFileSync(where(path), data),
  };
  for (const [name, fn] of Object.entries(sync)) {
    const base = name.slice(0, -4);
    if (typeof shim[name] !== 'function') shim[name] = fn;
    if (typeof shim[base] !== 'function') {
      shim[base] = (...args) => {
        const done = args.pop();
        callback(() => shim[name](...args), done);
      };
    }
  }
  installMoreFs(shim, where);
  for (const name of Object.keys(shim)) {
    const base = name.slice(0, -4);
    if (!name.endsWith('Sync') || typeof shim[name] !== 'function' || typeof shim[base] === 'function') continue;
    shim[base] = CALLBACK_SHAPES[base]?.((...args) => shim[name](...args)) ?? ((...args) => {
      const done = args.pop();
      if (typeof done !== 'function') throw Object.assign(new TypeError(`The "cb" argument must be of type function. Received ${done === undefined ? 'undefined' : typeof done}`), { code: 'ERR_INVALID_ARG_TYPE' });
      callback(() => shim[name](...args), done);
    });
  }
  for (const name of Object.keys(shim)) {
    const base = name.slice(0, -4);
    if (!name.endsWith('Sync') || FD_BASED.has(base) || typeof shim[name] !== 'function' || !shim.promises || typeof shim.promises[base] === 'function') continue;
    shim.promises[base] = async (...args) => shim[name](...args);
  }
  if (shim.promises && !shim.promises.constants) shim.promises.constants = shim.constants;
  installWatch(shim, where);
  return shim;
};

import { builtinModules, VirtualFS, VirtualFSAdapter } from './engine/index.js';
import { encodedContent } from './engine/utils/binary-encoding.js';
import * as fs from './shims/fs.js';
import { ioCallback } from './node-activity.js';
import { installWatch } from './node-watch.js';
import { installFsStreams } from './node-fs-streams.js';
import { createNodeFs, pathName } from './node-fs-api.js';
import { copyWith } from './node-fs-copy.js';
import { globWith } from './node-fs-glob.js';
import { Dir } from './node-fs-handles.js';
import { addCallbacks, addPromises } from './node-fs-forms.js';
import { Dirent, FS_CONSTANTS, optionsOf, Stats, unixSeconds } from './node-fs-values.js';
import { posix } from 'gm-lib';
import { decodeBytes, encodeText } from './byte-text.js';
import { isDevice, systemBytes, systemEntry, systemSize } from './system-paths.js';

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

const madeStat = (entry) => ({
  isFile: entry.kind === 'file',
  isDirectory: entry.kind === 'directory',
  isSymbolicLink: false,
  isCharacterDevice: entry.kind === 'device',
  mode: { device: 0o666, directory: 0o755 }[entry.kind] ?? entry.mode,
  size: systemSize(entry),
  mtime: new Date(0),
});

const wellFormed = (content) => (typeof content === 'string' && !content.isWellFormed() ? encodeText(content) : content);

export class WorkspaceAdapter extends VirtualFSAdapter {
  constructor(vfs, commands = () => [], internal = []) {
    super(vfs);
    this.commands = commands;
    this.internal = internal;
  }

  resolvePath(base, path) {
    return fs.pathFrom(base, path);
  }

  made(path) {
    return systemEntry(path, this.commands, this.internal);
  }

  entries(path) {
    const entry = this.made(path);
    const real = entry && !fs.statSync(path, { throwIfNoEntry: false }) ? [] : fs.readdirSync(path);
    return [...new Set([...real, ...(entry?.names ?? [])])];
  }

  madeFile(path) {
    const entry = isDevice(path) || !fs.statSync(path, { throwIfNoEntry: false }) ? this.made(path) : null;
    return entry && entry.kind !== 'directory' ? entry : null;
  }

  async readFile(path, options) {
    const encoding = typeof options === 'string' ? options : options?.encoding ?? 'utf8';
    if (/^utf-?8$/i.test(encoding)) return decodeBytes(new Uint8Array(await this.readFileBuffer(path)));
    const entry = this.madeFile(path);
    return entry ? decodeBytes(systemBytes(entry)) : super.readFile(path, options);
  }

  async readFileBuffer(path) {
    const entry = this.madeFile(path);
    return entry ? systemBytes(entry) : super.readFileBuffer(path);
  }

  async writeFile(path, content, options) {
    if (!isDevice(path)) await super.writeFile(path, wellFormed(encodedContent(content, options)), options);
  }

  async exists(path) {
    return (await super.exists(path).catch(() => false)) || this.made(path) !== null;
  }

  async stat(path) {
    const real = fs.statSync(path, { throwIfNoEntry: false });
    if (real) return fsStat(real, path);
    const entry = this.made(path);
    return entry ? madeStat(entry) : fsStat(fs.statSync(path), path);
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
    if (!isDevice(path)) fs.appendFileSync(path, bytesOf(wellFormed(encodedContent(content, options))));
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

export const extendFsShim = (shim, { vfs, cwd, commands }) => {
  const { sync, entriesOf, where, release } = createNodeFs({ cwd, commands, stopped: () => vfs.stopped?.() === true });
  Object.assign(shim, sync, { constants: FS_CONSTANTS, Stats, Dirent, Dir, _toUnixTimestamp: unixSeconds });
  for (const name of ['F_OK', 'R_OK', 'W_OK', 'X_OK']) shim[name] = FS_CONSTANTS[name];
  installFsStreams(shim);
  Object.assign(shim, {
    cpSync: copyWith(shim, where, false),
    globSync: globWith(shim, where),
    opendirSync: (path, options) => new Dir(pathName(path), entriesOf(path, { ...optionsOf(options), withFileTypes: true })),
    lineReader: () => builtinModules.readline,
  });
  Object.defineProperty(shim, 'lineReader', { enumerable: false });
  addCallbacks(shim);
  addPromises(shim, where);
  installWatch(shim, where);
  return release;
};

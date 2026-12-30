import { posix } from 'gm-lib';
import { memoryDirectory } from '../../web/freddie/memory-directory.js';
import { diskDirectory } from './disk-directory.mjs';

export const opfs = process.env.THEBIRD_DRIVE_DISK ? diskDirectory(`${process.env.THEBIRD_DRIVE_DISK}/opfs`) : memoryDirectory();
Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
if (process.env.THEBIRD_DRIVE_DISK) globalThis.BroadcastChannel = undefined;
const shim = await import('../../web/shims/fs.js');
await shim.hydrate();

const plain = (value) => (typeof value === 'string' ? value : Buffer.from(value));
const toMs = (value) => (value instanceof Date ? value.getTime() : value * 1000);
let made = 0;

export const { existsSync, readlinkSync, renameSync, rmSync, statSync, lstatSync, symlinkSync, openSync, closeSync, writeSync, appendFileSync, mkdirSync, linkSync } = shim;
export const writeFileSync = (path, data, options) => {
  const fresh = !shim.existsSync(path);
  shim.writeFileSync(path, data, options);
  if (fresh && options?.mode !== undefined) shim.setAttrSync(path, true, 'mode', options.mode);
};
export const readFileSync = (path, options) => plain(shim.readFileSync(path, options));
export const chmodSync = (path, mode) => shim.setAttrSync(path, true, 'mode', mode);
export const utimesSync = (path, atime, mtime) => {
  shim.setAttrSync(path, true, 'atime', toMs(atime));
  shim.setAttrSync(path, true, 'mtime', toMs(mtime));
};
export const mkdtempSync = (prefix) => shim.mkdtempSync(prefix);
export const readdirSync = (path, { withFileTypes = false, recursive = false } = {}) => {
  const walk = (folder) => shim.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const found = Object.assign(entry, { parentPath: folder });
    return recursive && entry.isDirectory() ? [found, ...walk(posix.join(folder, entry.name))] : [found];
  });
  const entries = walk(path);
  return withFileTypes ? entries : entries.map((entry) => posix.join(entry.parentPath, entry.name).slice(path.replace(/\/$/, '').length + 1));
};
export const sandboxHome = () => {
  made += 1;
  const home = `/boxes/${made}`;
  mkdirSync(home, { recursive: true });
  return home;
};

const later = (work) => async (...args) => work(...args);
export const writeFile = later(writeFileSync);
export const readFile = later(readFileSync);
export const mkdir = later(mkdirSync);
export const rm = later(rmSync);
export const unlink = later(shim.unlinkSync);
export const rename = later(renameSync);
export const symlink = later(symlinkSync);
export const readlink = later(readlinkSync);
export const lstat = later(lstatSync);
export const stat = later(statSync);
export const utimes = later(utimesSync);
export const chmod = later(chmodSync);
export const appendFile = later(appendFileSync);
export const readdir = later(readdirSync);

import * as fs from '../shims/fs.js';
import { posix } from 'gm-lib';

export const { appendFileSync, closeSync, existsSync, flushFs, mkdirSync, mkdtempSync, onChange, openPaths, openSync, pendingWrites, readFileSync, readlinkSync, readSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } = fs;

export const inFolder = (path) => fs.listFolders().some((folder) => path === folder.path || path.startsWith(`${folder.path}/`));

export const lstatSync = (path, options) => {
  const info = fs.lstatSync(path, options);
  return info && { ...info, blocks: Math.ceil(info.size / 512) };
};

export const chmodSync = (path, mode) => {
  if ((fs.statSync(path).mode & 0o7777) !== mode) fs.setAttrSync(path, true, 'mode', mode);
};

export const utimesSync = (path, atime, mtime) => fs.setAttrSync(path, true, 'mtime', Number(mtime));

export const readdirSync = (path, { withFileTypes = false, recursive = false } = {}) => {
  const entries = fs.readdirSync(path, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((entry) => {
    const made = Object.assign(entry, { parentPath: path });
    return recursive && entry.isDirectory() ? [made, ...readdirSync(posix.join(path, entry.name), { withFileTypes: true, recursive })] : [made];
  });
  return withFileTypes ? entries : entries.map((entry) => posix.join(entry.parentPath, entry.name).slice(posix.join(path, '/').length));
};

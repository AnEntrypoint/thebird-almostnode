import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmdirSync, setAttrSync, statSync, symlinkSync, unlinkSync, writeFileSync } from './shims/fs.js';

const described = (info) => ({ kind: info.isDirectory() ? 2 : info.isSymbolicLink() ? 3 : 1, mode: info.mode, size: info.size, mtimeMs: info.mtimeMs });

const attempt = (work) => {
  try {
    work();
    return true;
  } catch {
    return false;
  }
};

export const nativeFs = {
  stat(path) {
    return existsSync(path) ? described(statSync(path)) : null;
  },
  lstat(path) {
    const info = lstatSync(path, { throwIfNoEntry: false });
    return info ? described(info) : null;
  },
  mkdir: (path) => attempt(() => mkdirSync(path)),
  unlink: (path) => attempt(() => unlinkSync(path)),
  readdir(path) {
    try {
      return readdirSync(path);
    } catch {
      return undefined;
    }
  },
  rmdir: (path) => attempt(() => rmdirSync(path)),
  readFile(path) {
    try {
      return new Uint8Array(readFileSync(path)).buffer;
    } catch {
      return undefined;
    }
  },
  writeFile: (path, buffer) => attempt(() => writeFileSync(path, new Uint8Array(buffer))),
  readlink: (path) => readlinkSync(path),
  symlink: (target, path) => attempt(() => symlinkSync(target, path)),
  chmod: (path, mode) => setAttrSync(path, true, 'mode', mode),
};

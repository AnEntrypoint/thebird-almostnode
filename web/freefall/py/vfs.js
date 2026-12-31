import { FileExistsError, FileNotFoundError, IsADirectoryError, NotADirectoryError, OSError } from './core.js';

const seconds = () => Date.now() / 1000;

export const normalize = (path) => {
  const parts = [];
  for (const part of String(path).split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return `/${parts.join('/')}`;
};
const parentOf = (path) => path.slice(0, path.lastIndexOf('/')) || '/';

class MemoryFs {
  constructor() {
    this.nodes = new Map([['/', { dir: true, mode: 0o700, mtime: seconds() }]]);
    this.changed = () => {};
  }
  stat(path) {
    const node = this.nodes.get(normalize(path));
    if (!node) return null;
    return { dir: node.dir, size: node.dir ? 4096 : node.data.length, mode: node.mode, mtime: node.mtime, symlink: false };
  }
  read(path) {
    const node = this.nodes.get(normalize(path));
    if (!node) throw new FileNotFoundError(2, 'No such file or directory', String(path));
    if (node.dir) throw new IsADirectoryError(21, 'Is a directory', String(path));
    return node.data;
  }
  write(path, data, mode) {
    const at = normalize(path);
    const parent = this.nodes.get(parentOf(at));
    if (!parent) throw new FileNotFoundError(2, 'No such file or directory', String(path));
    if (!parent.dir) throw new NotADirectoryError(20, 'Not a directory', String(path));
    const node = this.nodes.get(at);
    if (node?.dir) throw new IsADirectoryError(21, 'Is a directory', String(path));
    this.nodes.set(at, { dir: false, data, mode: node?.mode ?? mode ?? 0o600, mtime: seconds() });
    this.changed();
  }
  mkdir(path, mode = 0o700) {
    const at = normalize(path);
    mode &= ~0o022;
    if (this.nodes.has(at)) throw new FileExistsError(17, 'File exists', String(path));
    const parent = this.nodes.get(parentOf(at));
    if (!parent) throw new FileNotFoundError(2, 'No such file or directory', String(path));
    if (!parent.dir) throw new NotADirectoryError(20, 'Not a directory', String(path));
    this.nodes.set(at, { dir: true, mode, mtime: seconds() });
    this.changed();
  }
  list(path) {
    const at = normalize(path);
    const node = this.nodes.get(at);
    if (!node) throw new FileNotFoundError(2, 'No such file or directory', String(path));
    if (!node.dir) throw new NotADirectoryError(20, 'Not a directory', String(path));
    const prefix = at === '/' ? '/' : `${at}/`;
    return [...this.nodes.keys()].filter((k) => k !== '/' && k.startsWith(prefix) && !k.slice(prefix.length).includes('/')).map((k) => k.slice(prefix.length));
  }
  unlink(path) {
    const at = normalize(path);
    const node = this.nodes.get(at);
    if (!node) throw new FileNotFoundError(2, 'No such file or directory', String(path));
    if (node.dir) throw new IsADirectoryError(21, 'Is a directory', String(path));
    this.nodes.delete(at);
    this.changed();
  }
  rmdir(path) {
    const at = normalize(path);
    if (this.list(at).length) throw new OSError(39, 'Directory not empty', String(path));
    this.nodes.delete(at);
    this.changed();
  }
  rename(from, to) {
    const a = normalize(from);
    const b = normalize(to);
    if (!this.nodes.has(a)) throw new FileNotFoundError(2, 'No such file or directory', String(from));
    const moved = [...this.nodes.keys()].filter((k) => k === a || k.startsWith(`${a}/`));
    for (const key of moved) {
      const node = this.nodes.get(key);
      this.nodes.delete(key);
      this.nodes.set(b + key.slice(a.length), node);
    }
    this.changed();
  }
  chmod(path, mode) {
    const node = this.nodes.get(normalize(path));
    if (!node) throw new FileNotFoundError(2, 'No such file or directory', String(path));
    node.mode = mode;
    this.changed();
  }
  snapshot() {
    return [...this.nodes].map(([path, node]) => [path, { ...node }]);
  }
  restore(entries) {
    for (const [path, node] of entries) this.nodes.set(path, node);
  }
}

export const memory = new MemoryFs();
export let fs = memory;
export const setFs = (backend) => {
  fs = backend;
};

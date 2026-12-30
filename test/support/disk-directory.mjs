import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SWAP = '.thebird-swap';
const missing = (name) => Object.assign(new Error(`${name} not found`), { name: 'NotFoundError' });
const mismatch = (name) => Object.assign(new Error(`${name} is of another kind`), { name: 'TypeMismatchError' });
const found = (path) => statSync(path, { throwIfNoEntry: false });
const replace = (path, bytes) => {
  writeFileSync(path + SWAP, bytes);
  renameSync(path + SWAP, path);
};

const fileHandle = (path, name) => ({
  kind: 'file',
  getFile: async () => new File([readFileSync(path)], name, { lastModified: Math.floor(found(path).mtimeMs) }),
  createWritable: async () => {
    const chunks = [];
    return {
      write: async (data) => chunks.push(Buffer.from(data)),
      close: async () => replace(path, Buffer.concat(chunks)),
    };
  },
});

export const diskDirectory = (folder) => {
  mkdirSync(folder, { recursive: true });
  const handleOf = (name) => (found(join(folder, name)).isDirectory() ? diskDirectory(join(folder, name)) : fileHandle(join(folder, name), name));
  const names = () => readdirSync(folder).filter((name) => !name.endsWith(SWAP));
  return {
    kind: 'directory',
    getDirectoryHandle: async (name, { create = false } = {}) => {
      if (found(join(folder, name))?.isFile()) throw mismatch(name);
      if (!create && !found(join(folder, name))) throw missing(name);
      return diskDirectory(join(folder, name));
    },
    getFileHandle: async (name, { create = false } = {}) => {
      const path = join(folder, name);
      if (found(path)?.isDirectory()) throw mismatch(name);
      if (!found(path)?.isFile()) {
        if (!create) throw missing(name);
        writeFileSync(path, '');
      }
      return fileHandle(path, name);
    },
    removeEntry: async (name) => {
      if (!found(join(folder, name))) throw missing(name);
      rmSync(join(folder, name), { recursive: true });
    },
    keys: async function* keys() {
      yield* names();
    },
    entries: async function* entries() {
      for (const name of names()) yield [name, handleOf(name)];
    },
  };
};

export const diskJournal = (file) => ({
  read: () => (found(file) ? readFileSync(file, 'utf8') : ''),
  append: (text) => appendFileSync(file, text),
  rewrite: (text) => replace(file, text),
  close() {},
});

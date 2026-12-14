import { freddieMount } from '../shims/sandbox.js';

const absent = (error) => {
  if (error?.name === 'NotFoundError') return undefined;
  throw error;
};

const decoder = new TextDecoder();

const parts = (path) => path.split('/').filter(Boolean);

export const createStore = (root) => {
  const dirOf = async (names, create) => {
    let dir = root;
    for (const name of names) {
      dir = await dir.getDirectoryHandle(name, { create }).catch(absent);
      if (dir === undefined) return undefined;
    }
    return dir;
  };
  const handleOf = async (path, create) => {
    const names = parts(path);
    const leaf = names.pop();
    return (await dirOf(names, create))?.getFileHandle(leaf, { create }).catch(absent);
  };
  const snapshot = async (path) => {
    const file = await (await handleOf(path, false))?.getFile().catch(absent);
    return file && { file, revision: `${file.size}:${file.lastModified}` };
  };
  const edit = async (path, work) => {
    const handle = await handleOf(path, true);
    const keep = await handle.getFile();
    const writable = await handle.createWritable({ keepExistingData: true });
    await work(writable, keep.size);
    await writable.close();
  };
  const store = {
    async read(path, limit) {
      const found = await snapshot(path);
      return found && { bytes: new Uint8Array(await (limit === undefined ? found.file : found.file.slice(0, limit)).arrayBuffer()), revision: found.revision };
    },
    async text(path) {
      const found = await store.read(path);
      return found && decoder.decode(found.bytes);
    },
    async revision(path) {
      return (await snapshot(path))?.revision;
    },
    write: (path, data) => edit(path, async (writable) => {
      await writable.truncate(0);
      await writable.write(data);
    }),
    append: (path, data) => edit(path, async (writable, size) => {
      await writable.seek(size);
      await writable.write(data);
    }),
    truncate: (path, size) => edit(path, (writable) => writable.truncate(size)),
    async list(path) {
      const dir = await dirOf(parts(path), false);
      const names = [];
      if (dir) for await (const name of dir.keys()) names.push(name);
      return names;
    },
  };
  return store;
};

export const openFreddieStore = async (mount = freddieMount()) => createStore(await (await globalThis.navigator.storage.getDirectory()).getDirectoryHandle(mount, { create: true }));

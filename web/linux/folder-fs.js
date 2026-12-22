const CODES = {
  NotFoundError: 'ENOENT',
  TypeMismatchError: 'ENOTDIR',
  InvalidModificationError: 'ENOTEMPTY',
  NoModificationAllowedError: 'EBUSY',
  NotAllowedError: 'EACCES',
  QuotaExceededError: 'ENOSPC',
  TypeError: 'EINVAL',
};

const coded = (work) => async (...args) => {
  try {
    return await work(...args);
  } catch (error) {
    throw Object.assign(new Error(error.message), { code: error.code?.toString().startsWith('E') ? error.code : CODES[error.name] ?? 'EIO' });
  }
};

const codedAll = (table) => Object.fromEntries(Object.entries(table).map(([name, work]) => [name, coded(work)]));

const split = (path) => {
  const at = path.lastIndexOf('/');
  return [path.slice(0, at), path.slice(at + 1)];
};

const attrOf = async (handle) => {
  if (handle.kind === 'directory') return { type: 'dir', mode: 0o755 };
  const { size, lastModified } = await handle.getFile();
  return { type: 'file', mode: 0o644, size, mtimeMs: lastModified };
};

const openFile = (handle) => {
  let sink = null;
  let size = 0;

  const writer = async () => {
    sink ??= handle.getFile().then((file) => {
      size = file.size;
      return handle.createWritable({ keepExistingData: true });
    });
    return sink;
  };
  const flush = async () => {
    const open = sink;
    sink = null;
    await (await open)?.close();
  };

  return codedAll({
    async read(offset, length) {
      await flush();
      const file = await handle.getFile();
      return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
    },
    async write(offset, data) {
      const out = await writer();
      await out.write({ type: 'write', position: offset, data: data.slice() });
      size = Math.max(size, offset + data.length);
      return data.length;
    },
    async getattr() {
      if (!sink) return attrOf(handle);
      await sink;
      return { type: 'file', mode: 0o644, size, mtimeMs: Date.now() };
    },
    async setattr({ size: wanted }) {
      if (wanted === undefined) return;
      const out = await writer();
      await out.truncate(wanted);
      size = wanted;
    },
    fsync: flush,
    close: flush,
  });
};

const copy = async (handle, folder, name) => {
  if (handle.kind === 'file') {
    const target = await folder.getFileHandle(name, { create: true });
    await (await handle.getFile()).stream().pipeTo(await target.createWritable());
    return;
  }
  const target = await folder.getDirectoryHandle(name, { create: true });
  for await (const entry of handle.values()) await copy(entry, target, entry.name);
};

export const createFolderFs = (root) => {
  const folderOf = async (path) => {
    let folder = root;
    for (const name of path.split('/').filter(Boolean)) folder = await folder.getDirectoryHandle(name);
    return folder;
  };

  const parentOf = async (path) => {
    const [folder, name] = split(path);
    return [await folderOf(folder), name];
  };

  const handleOf = async (path) => {
    if (path === '/') return root;
    const [folder, name] = await parentOf(path);
    return folder.getFileHandle(name).catch((error) => (error.name === 'TypeMismatchError' ? folder.getDirectoryHandle(name) : Promise.reject(error)));
  };

  return codedAll({
    getattr: async (path) => attrOf(await handleOf(path)),
    async readdir(path) {
      const entries = [];
      for await (const { name, kind } of (await folderOf(path)).values()) entries.push({ name, type: kind === 'directory' ? 'dir' : 'file' });
      return entries;
    },
    async open(path, { truncate }) {
      const file = openFile(await handleOf(path));
      if (truncate) await file.setattr({ size: 0 });
      return file;
    },
    async create(path) {
      const [folder, name] = await parentOf(path);
      return openFile(await folder.getFileHandle(name, { create: true }));
    },
    async mkdir(path) {
      const [folder, name] = await parentOf(path);
      await folder.getDirectoryHandle(name, { create: true });
    },
    async remove(path) {
      const [folder, name] = await parentOf(path);
      await folder.removeEntry(name);
    },
    async rename(from, to) {
      const [source, [oldFolder, oldName], [folder, name]] = await Promise.all([handleOf(from), parentOf(from), parentOf(to)]);
      await copy(source, folder, name);
      await oldFolder.removeEntry(oldName, { recursive: true });
    },
    async setattr(path, attr) {
      if (attr.size === undefined) return;
      const file = openFile(await handleOf(path));
      await file.setattr(attr);
      await file.close();
    },
  });
};

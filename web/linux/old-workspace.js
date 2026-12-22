const ESCAPED = /\uf05c([0-9a-f]{4})/g;
const MODES = /^\/workspace(\/|$)/;
const MOVED = 'moved-to-linux';

const fail = (code, path) => Object.assign(new Error(`${code}: '${path}'`), { code });
const nameOf = (name) => name.replace(ESCAPED, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

const readJson = async (folder, name) => {
  try {
    const file = await (await (await folder.getDirectoryHandle('.thebird')).getFileHandle(name)).getFile();
    return new Map(JSON.parse(await file.text()));
  } catch {
    return new Map();
  }
};

export const createOldWorkspace = async (mount) => {
  const storage = await navigator.storage.getDirectory();
  let root;
  try {
    root = await storage.getDirectoryHandle(mount);
  } catch {
    return null;
  }
  if (await root.getFileHandle(MOVED).then(() => true, () => false)) return null;
  const [links, attrs] = await Promise.all([readJson(root, 'links.json'), readJson(root, 'attrs.json')]);
  const folders = new Map([['/', Promise.resolve(root)]]);

  const entriesOf = async (path) => {
    const folder = await folderOf(path);
    const entries = new Map();
    for await (const [name, handle] of folder.entries()) entries.set(nameOf(name), handle);
    return entries;
  };

  const folderOf = (path) => {
    if (!folders.has(path)) folders.set(path, handleOf(path).then((handle) => (handle.kind === 'directory' ? handle : Promise.reject(fail('ENOTDIR', path)))));
    return folders.get(path);
  };

  const handleOf = async (path) => {
    if (path === '/') return root;
    const at = path.lastIndexOf('/');
    const handle = (await entriesOf(path.slice(0, at) || '/')).get(path.slice(at + 1));
    if (!handle) throw fail('ENOENT', path);
    return handle;
  };

  const done = () => root.getFileHandle(MOVED, { create: true });

  const fs = {
    async getattr(path) {
      if (links.has(path)) return { type: 'symlink', mode: 0o777, size: links.get(path).length };
      const handle = await handleOf(path);
      const mode = MODES.test(path) ? attrs.get(path)?.mode : undefined;
      if (handle.kind === 'directory') return { type: 'dir', mode: mode ?? 0o755 };
      const file = await handle.getFile();
      return { type: 'file', mode: mode ?? 0o644, size: file.size, mtimeMs: file.lastModified };
    },
    async readdir(path) {
      const prefix = path === '/' ? '/' : `${path}/`;
      const linked = [...links.keys()].filter((link) => link.startsWith(prefix) && !link.includes('/', prefix.length)).map((link) => ({ name: link.slice(prefix.length), type: 'symlink' }));
      return [...linked, ...[...await entriesOf(path)].map(([name, handle]) => ({ name, type: handle.kind === 'directory' ? 'dir' : 'file' }))];
    },
    readlink: (path) => links.get(path),
    async open(path) {
      const file = await (await handleOf(path)).getFile();
      return { read: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()) };
    },
  };

  return { fs, done };
};

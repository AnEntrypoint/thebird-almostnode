const missing = (name) => Object.assign(new Error(`${name} not found`), { name: 'NotFoundError' });
const mismatch = () => Object.assign(new Error('The path supplied exists, but was not an entry of requested type.'), { name: 'TypeMismatchError' });
const allowed = (name) => {
  if (name === '' || name === '.' || name === '..' || /[\\/]/.test(name)) throw new TypeError('Name is not allowed.');
  return name.toWellFormed();
};

const fileHandle = (name, cell) => ({
  kind: 'file',
  getFile: async () => new File([cell.bytes], name, { lastModified: cell.version }),
  createWritable: async ({ keepExistingData = false } = {}) => {
    let bytes = keepExistingData ? Uint8Array.from(cell.bytes) : new Uint8Array();
    let at = 0;
    return {
      seek: async (offset) => {
        at = offset;
      },
      truncate: async (size) => {
        const next = new Uint8Array(size);
        next.set(bytes.subarray(0, size));
        bytes = next;
        at = Math.min(at, size);
      },
      write: async (data) => {
        const chunk = typeof data === 'string' ? new TextEncoder().encode(data) : data;
        const next = new Uint8Array(Math.max(bytes.length, at + chunk.length));
        next.set(bytes);
        next.set(chunk, at);
        bytes = next;
        at += chunk.length;
      },
      close: async () => {
        cell.bytes = bytes;
        cell.version += 1;
      },
    };
  },
});

export const memoryDirectory = () => {
  const children = new Map();
  const child = (given, kind, create, make) => {
    const name = allowed(given);
    if (!children.has(name)) {
      if (!create) throw missing(name);
      children.set(name, make());
    }
    const found = children.get(name);
    if ((found.kind ?? 'file') !== kind) throw mismatch();
    return found;
  };
  return {
    getDirectoryHandle: async (name, { create = false } = {}) => child(name, 'directory', create, memoryDirectory),
    getFileHandle: async (name, { create = false } = {}) => fileHandle(name, child(name, 'file', create, () => ({ bytes: new Uint8Array(), version: 1 }))),
    kind: 'directory',
    removeEntry: async (given) => {
      const name = allowed(given);
      if (!children.has(name)) throw missing(name);
      children.delete(name);
    },
    keys: async function* keys() {
      yield* children.keys();
    },
    entries: async function* entries() {
      for (const [name, value] of children) yield [name, value.kind === 'directory' ? value : fileHandle(name, value)];
    },
  };
};

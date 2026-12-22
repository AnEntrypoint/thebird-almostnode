const CHUNK = 1024 ** 2;
const CHUNKS_KEPT = 64;
const AGAIN_MS = 1000;
const base = new URL(`${import.meta.env.BASE_URL}opt/`, location.href);

const fail = (code) => Object.assign(new Error(code), { code });

const download = async (path, options) => {
  const response = await fetch(new URL(path, base), options);
  if (!response.ok) throw Object.assign(new Error(`${response.url} answered ${response.status}`), { final: response.status < 500 && response.status !== 429 });
  return new Uint8Array(await response.arrayBuffer());
};

const downloaded = (path, options) => download(path, options).catch(async (error) => {
  if (error.final) throw error;
  await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
  return downloaded(path, options);
});

export const guestFs = async () => {
  const chunks = new Map();
  const tree = new Map([['/', { type: 'dir', mode: 0o755, names: new Map() }]]);

  const folder = (path) => {
    if (!tree.has(path)) add(path, { type: 'dir', mode: 0o755, names: new Map() });
    return tree.get(path);
  };
  const add = (path, node) => {
    const at = path.lastIndexOf('/');
    folder(path.slice(0, at) || '/').names.set(path.slice(at + 1), node.type);
    tree.set(path, node);
  };
  for (const [path, mode, size] of JSON.parse(new TextDecoder().decode(await downloaded('index.json', { cache: 'no-cache' })))) add(`/${path}`, { type: 'file', mode, size, uid: 0, gid: 0 });

  const nodeOf = (path) => {
    if (!tree.has(path)) throw fail('ENOENT');
    return tree.get(path);
  };

  const chunkOf = (path, size, number) => {
    const key = `${number} ${path}`;
    if (!chunks.has(key)) {
      const range = size > CHUNK ? { headers: { range: `bytes=${number * CHUNK}-${Math.min(size, (number + 1) * CHUNK) - 1}` } } : {};
      const bytes = downloaded(path.slice(1), range);
      bytes.catch(() => chunks.delete(key));
      chunks.set(key, bytes);
      if (chunks.size > CHUNKS_KEPT) chunks.delete(chunks.keys().next().value);
    }
    return chunks.get(key);
  };

  return {
    getattr: (path) => {
      const { names, ...attributes } = nodeOf(path);
      return attributes;
    },
    readdir: (path) => [...nodeOf(path).names].map(([name, type]) => ({ name, type })),
    open(path) {
      const { size } = nodeOf(path);
      return {
        async read(offset, length) {
          const number = Math.floor(offset / CHUNK);
          const from = offset - number * CHUNK;
          return offset >= size ? new Uint8Array(0) : (await chunkOf(path, size, number)).subarray(from, from + length);
        },
      };
    },
  };
};

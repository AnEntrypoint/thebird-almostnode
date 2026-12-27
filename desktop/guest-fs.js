import { ZSTDDecoder } from 'zstddec';
import { GUEST_CHUNK as CHUNK } from './image-pieces.js';
import { missing } from './newer-site.js';

const CHUNKS_KEPT = 64;
const AGAIN_MS = 1000;
const base = new URL(`${import.meta.env.BASE_URL}opt/`, location.href);

const fail = (code) => Object.assign(new Error(code), { code });

const download = async (path, options) => {
  const response = await fetch(new URL(path, base), options);
  if (response.status === (options.headers ? 206 : 200)) return new Uint8Array(await response.arrayBuffer());
  await response.body?.cancel();
  if (response.ok && options.cache !== 'reload') return download(path, { ...options, cache: 'reload' });
  throw Object.assign(new Error(`${response.url} answered ${response.status}`), { final: response.status < 500 && response.status !== 429 });
};

const downloaded = (path, options) => download(path, options).catch(async (error) => {
  if (error.final) missing();
  await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
  return downloaded(path, options);
});

const decoder = new ZSTDDecoder();
let decoding;

const unpacked = async (packed, length, name) => {
  await (decoding ??= decoder.init());
  const bytes = decoder.decode(packed, length);
  if (bytes.length !== length) throw new Error(`${name} has a damaged part`);
  return bytes;
};

const range = (from, to) => ({ headers: { range: `bytes=${from}-${to - 1}` } });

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
  for (const [path, mode, size, name, frames] of JSON.parse(new TextDecoder().decode(await downloaded('index.json', { cache: 'no-cache' })))) {
    let end = 0;
    add(`/${path}`, { type: 'file', mode, size, uid: 0, gid: 0, from: name, ends: frames?.map((length) => (end += length)) });
  }

  const nodeOf = (path) => {
    if (!tree.has(path)) throw fail('ENOENT');
    return tree.get(path);
  };

  const chunkOf = ({ from: name, size, ends }, number) => {
    const key = `${number} ${name}`;
    if (!chunks.has(key)) {
      const from = number * CHUNK;
      const to = Math.min(size, from + CHUNK);
      const stored = size <= CHUNK ? {} : ends ? range(ends[number - 1] ?? 0, ends[number]) : range(from, to);
      const bytes = ends ? downloaded(name, stored).then((packed) => unpacked(packed, to - from, name)) : downloaded(name, stored);
      bytes.catch(() => chunks.delete(key));
      chunks.set(key, bytes);
      if (chunks.size > CHUNKS_KEPT) chunks.delete(chunks.keys().next().value);
    }
    return chunks.get(key);
  };

  return {
    getattr: (path) => {
      const { names, from, ends, ...attributes } = nodeOf(path);
      return attributes;
    },
    readdir: (path) => [...nodeOf(path).names].map(([name, type]) => ({ name, type })),
    open(path) {
      const file = nodeOf(path);
      const { size } = file;
      return {
        async read(offset, length) {
          const number = Math.floor(offset / CHUNK);
          const start = offset - number * CHUNK;
          return offset >= size ? new Uint8Array(0) : (await chunkOf(file, number)).subarray(start, start + length);
        },
      };
    },
  };
};

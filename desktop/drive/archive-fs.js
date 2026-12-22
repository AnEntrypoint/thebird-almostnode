const CHUNK = 2 * 1024 ** 2;
const KEPT = 32;
const AHEAD = 4;
const ANSWER_MS = 60_000;
const FILE = /^\/([^/]+)\/(\d+)-(\d+)(-x)?\/[^/]+$/;
const FOLDER = /^(\/[^/]+){0,2}\/?$/;
const OWNER = { uid: 1000, gid: 1000 };

const fail = (code) => Object.assign(new Error(code), { code });

export const createArchive = ({ token, bring, fetch = (...args) => globalThis.fetch(...args) }) => {
  const chunks = new Map();

  const fileAt = (path) => {
    const [, id, size, mtime, exec] = FILE.exec(path) ?? [];
    if (id === undefined) throw fail('ENOENT');
    return { id, size: Number(size), mtime: Number(mtime), mode: exec ? 0o755 : 0o644 };
  };

  const load = async (id, from, to) => {
    const signal = AbortSignal.timeout(ANSWER_MS);
    const late = new Promise((_, reject) => signal.addEventListener('abort', reject));
    const ask = async (old) => {
      const key = await Promise.race([token(old), late]);
      const reply = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, { headers: { authorization: `Bearer ${key}`, range: `bytes=${from}-${to - 1}` }, signal });
      return reply.status === 401 && key && old === undefined ? ask(key) : reply;
    };
    const reply = await ask().catch(() => null);
    if (!reply?.ok) throw fail('EIO');
    return new Uint8Array(await reply.arrayBuffer());
  };

  const chunkOf = ({ id, size, mtime }, number) => {
    const key = `${id} ${size} ${mtime} ${number}`;
    const held = chunks.get(key) ?? load(id, number * CHUNK, Math.min(size, (number + 1) * CHUNK));
    held.catch(() => chunks.delete(key));
    chunks.delete(key);
    chunks.set(key, held);
    if (chunks.size > KEPT) chunks.delete(chunks.keys().next().value);
    return held;
  };

  const local = async (path) => {
    await bring(fileAt(path).id, true).catch(({ code }) => { throw fail(code === 'ENOSPC' ? code : 'EIO'); });
    throw fail('ESTALE');
  };

  return {
    getattr(path) {
      if (FOLDER.test(path)) return { type: 'dir', mode: 0o755, ...OWNER };
      const { size, mtime, mode } = fileAt(path);
      return { type: 'file', mode, size, mtimeMs: mtime, ...OWNER };
    },
    readdir: () => [],
    setattr: local,
    open(path, flags) {
      if (flags.write) return local(path);
      const file = fileAt(path);
      const last = Math.ceil(file.size / CHUNK) - 1;
      const seen = new Set();
      let told = false;
      return {
        async read(offset, length) {
          if (offset >= file.size) return new Uint8Array(0);
          const number = Math.floor(offset / CHUNK);
          if (seen.has(number - 1)) for (let next = number + 1; next <= Math.min(last, number + AHEAD); next += 1) chunkOf(file, next).catch(() => {});
          const from = offset - number * CHUNK;
          const bytes = (await chunkOf(file, number)).subarray(from, from + length);
          seen.add(number);
          if (seen.size > last && !told) {
            told = true;
            bring(file.id, false).catch(() => {});
          }
          return bytes;
        },
      };
    },
  };
};

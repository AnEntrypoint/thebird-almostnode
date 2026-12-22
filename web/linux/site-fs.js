const NAMED_FILE = /\.[a-z0-9]+$/;
const MODULES = '/node_modules/';
const PACKAGE = /^\/node_modules\/(?:@[^/]+\/)?[^/]+\/package\.json$/;

const fail = (code, path) => Object.assign(new Error(`${code}: '${path}'`), { code });

const download = async (url) => {
  const response = await fetch(url, { headers: { 'x-guest': '1' } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};

export const createSiteFs = ({ base, held = {}, read = download }) => {
  const files = new Map(Object.entries(held).map(([path, text]) => [path, new TextEncoder().encode(text)]));
  const isFile = (path) => files.has(path) || (NAMED_FILE.test(path) && !path.endsWith(MODULES.slice(0, -1)));
  const urlOf = (path) => new URL(path.startsWith(MODULES) ? `../${path.slice(MODULES.length)}` : `.${path}`, base).href;

  const bytesOf = async (path) => {
    if (path.indexOf(MODULES, 1) !== -1 || (!files.has(path) && !PACKAGE.test(path) && path.endsWith('/package.json'))) throw fail('ENOENT', path);
    if (!files.has(path)) files.set(path, read(urlOf(path)));
    let bytes;
    try {
      bytes = await files.get(path);
    } catch (error) {
      files.delete(path);
      throw error;
    }
    if (bytes === null) throw fail('ENOENT', path);
    return bytes;
  };

  return {
    async getattr(path) {
      if (isFile(path)) return { type: 'file', mode: 0o755, size: (await bytesOf(path)).length };
      if (path.lastIndexOf(MODULES.slice(0, -1)) > 0) throw fail('ENOENT', path);
      return { type: 'dir', mode: 0o755 };
    },
    readdir: () => [],
    async open(path) {
      const bytes = await bytesOf(path);
      return { read: (offset, length) => bytes.subarray(offset, offset + length) };
    },
  };
};

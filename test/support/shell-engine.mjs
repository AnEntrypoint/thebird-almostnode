import { readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url));

const { createShell } = await import('../../web/bash-shell.js');
export const fs = await import('../../web/shims/fs.js');

export const freshShell = async (name) => {
  const home = `/workspace/${name}`;
  fs.mkdirSync(home, { recursive: true });
  const shell = await createShell();
  await shell.run(`cd ${home}`);
  const put = (path, content) => {
    fs.mkdirSync(`${home}/${path}`.replace(/\/[^/]*$/, ''), { recursive: true });
    fs.writeFileSync(`${home}/${path}`, content);
  };
  const read = (path, encoding = 'utf8') => (encoding ? fs.readFileSync(`${home}/${path}`, encoding) : Buffer.from(fs.readFileSync(`${home}/${path}`)));
  const has = (path) => fs.existsSync(`${home}/${path}`);
  return { home, shell, run: (command) => shell.run(command), put, read, has };
};

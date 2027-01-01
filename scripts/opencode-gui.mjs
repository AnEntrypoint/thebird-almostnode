import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

const made = join(import.meta.dirname, '..', '.thebird', 'opencode-gui');
export const PIN = join(import.meta.dirname, 'opencode-pin', 'gui.json');
const INDEX_START = '{"LICENSE":[0,';
const HEAD = '<meta charset="utf-8">';
const ROUTER = '<script type="module" src="../../../opencode/gui.js"></script>';
const LEFT_OUT = new Set(['sw.js']);
const SAFE = /^(?!.*(?:^|\/)\.\.?(?:\/|$))[\w.-]+(?:\/[\w.-]+)*$/;

const digest = (algorithm, bytes, encoding) => createHash(algorithm).update(bytes).digest(encoding);

export const interfaceFiles = (binary) => {
  const at = binary.indexOf(INDEX_START);
  if (at < 4 || binary.indexOf(INDEX_START, at + 1) !== -1) throw new Error('the web interface is not where it was in the opencode binary: look at how this version embeds it');
  const length = binary.readUInt32LE(at - 4);
  const data = at + length;
  return Object.entries(JSON.parse(binary.toString('utf8', at, data))).map(([name, [offset, size]]) => {
    if (!SAFE.test(name)) throw new Error(`the opencode binary names a file ${JSON.stringify(name)}`);
    if (data + offset + size > binary.length) throw new Error(`${name} runs past the end of the opencode binary`);
    return [name, brotliDecompressSync(binary.subarray(data + offset, data + offset + size))];
  });
};

export const routed = (html) => {
  if (!html.includes(HEAD)) throw new Error(`opencode's index.html no longer starts with ${HEAD}`);
  return html.replace(HEAD, HEAD + ROUTER);
};

const downloaded = ({ url, integrity }) => {
  const file = join(made, url.slice(url.lastIndexOf('/') + 1));
  const pinned = () => existsSync(file) && `sha512-${digest('sha512', readFileSync(file), 'base64')}` === integrity;
  if (!pinned()) {
    mkdirSync(made, { recursive: true });
    execFileSync('curl', ['-sSfL', '--retry', '3', '-o', file, url], { stdio: ['ignore', 'inherit', 'inherit'] });
    if (!pinned()) throw new Error(`${url} is not the pinned file`);
  }
  return file;
};

const unpacked = (pin, to) => {
  const work = join(made, 'work');
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  execFileSync('tar', ['-xzf', downloaded(pin), '-C', work, pin.binary], { stdio: ['ignore', 'inherit', 'inherit'] });
  for (const [name, bytes] of interfaceFiles(readFileSync(join(work, pin.binary)))) {
    if (LEFT_OUT.has(name)) continue;
    const file = join(to, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, name === 'index.html' ? routed(bytes.toString()) : bytes);
  }
  rmSync(work, { recursive: true, force: true });
};

export const bundleGui = (out) => {
  const key = digest('sha256', Buffer.concat([readFileSync(import.meta.filename), readFileSync(PIN)]), 'hex').slice(0, 16);
  const site = join(made, `site-${key}`);
  if (!existsSync(site)) {
    rmSync(`${site}.part`, { recursive: true, force: true });
    unpacked(JSON.parse(readFileSync(PIN, 'utf8')), `${site}.part`);
    for (const name of existsSync(made) ? readdirSync(made) : []) if (name.startsWith('site-') && !name.endsWith('.part')) rmSync(join(made, name), { recursive: true, force: true });
    renameSync(`${site}.part`, site);
  }
  cpSync(site, join(out, 'gui'), { recursive: true });
};

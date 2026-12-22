import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from './shims/fs.js';

const BLOCK = 512;
const MTIME = 499162500;
const PORTABLE = { uid: 0, gid: 0, uname: '', gname: '' };
const encoder = new TextEncoder();
const NEVER_DIRS = new Set(['.git', '.svn', '.hg', 'CVS', 'node_modules']);
const NEVER_ROOT = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', '.lock-wscript']);
const NEVER_FILE = (name) => name === '.npmignore' || name === '.gitignore' || name === '.npmrc' || name === '.DS_Store' || name === 'npm-debug.log' || name.startsWith('._') || /^\..*\.swp$/.test(name) || /\.orig$/.test(name) || /^\.wafpickle-\d+$/.test(name);
const ALWAYS = /^(readme|copying|license|licence)(\.[^/]*)?$/i;

const globBody = (glob) => {
  let text = '';
  for (let at = 0; at < glob.length; at++) {
    const char = glob[at];
    if (glob.startsWith('**/', at)) {
      text += '(?:.*/)?';
      at += 2;
    } else if (glob.startsWith('/**', at) && at + 3 === glob.length) {
      text += '(?:/.*)?';
      at += 2;
    } else if (glob.startsWith('**', at)) {
      text += '.*';
      at += 1;
    } else if (char === '*') text += '[^/]*';
    else if (char === '?') text += '[^/]';
    else if (char === '[') {
      const close = glob.indexOf(']', at + 1);
      if (close === -1) text += '\\[';
      else {
        text += `[${glob.slice(at + 1, close).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`;
        at = close;
      }
    } else if (char === '\\' && at + 1 < glob.length) text += `\\${glob[++at]}`;
    else text += char.replace(/[.+^${}()|]/g, '\\$&');
  }
  return text;
};

export const ignoreRule = (line) => {
  let pattern = line.replace(/(?<!\\)\s+$/, '');
  if (!pattern || pattern.startsWith('#')) return null;
  const negate = pattern.startsWith('!');
  if (negate) pattern = pattern.slice(1);
  const dirOnly = pattern.endsWith('/');
  pattern = pattern.replace(/\/+$/, '');
  if (!pattern) return null;
  const anchored = pattern.includes('/');
  const body = globBody(pattern.replace(/^\//, ''));
  return { negate, test: new RegExp(`^${anchored ? '' : '(?:.*/)?'}${body}${dirOnly ? '/.*' : '(?:/.*)?'}$`) };
};

const rulesIn = (dir) => {
  const source = ['.npmignore', '.gitignore'].map((name) => `${dir}/${name}`).find((path) => existsSync(path));
  return source ? readFileSync(source, 'utf8').split(/\r?\n/).map(ignoreRule).filter(Boolean) : [];
};

const ignoredBy = (scopes, path) => {
  let ignored = false;
  for (const { base, rules } of scopes) {
    const relative = base ? path.slice(base.length + 1) : path;
    for (const rule of rules) if (rule.test.test(relative)) ignored = !rule.negate;
  }
  return ignored;
};

const forced = (manifest) => {
  const bins = typeof manifest.bin === 'string' ? [manifest.bin] : Object.values(manifest.bin ?? {});
  return new Set([manifest.main, ...bins].filter((entry) => typeof entry === 'string').map((entry) => entry.replace(/^\.\//, '')));
};

export const packList = (dir, manifest) => {
  const listed = Array.isArray(manifest.files) ? manifest.files.map((entry) => ignoreRule(`/${String(entry).replace(/^\.\//, '')}`)).filter(Boolean) : null;
  const always = forced(manifest);
  const found = [];
  const walk = (relative, scopes) => {
    const full = relative ? `${dir}/${relative}` : dir;
    const own = relative || !listed ? rulesIn(full) : [];
    const inScope = own.length ? [...scopes, { base: relative, rules: own }] : scopes;
    for (const name of readdirSync(full).sort()) {
      const path = relative ? `${relative}/${name}` : name;
      const stat = lstatSync(`${dir}/${path}`);
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) {
        if (!NEVER_DIRS.has(name)) walk(path, inScope);
        continue;
      }
      if (NEVER_FILE(name) || (!relative && NEVER_ROOT.has(name))) continue;
      const kept = (!relative && (name === 'package.json' || ALWAYS.test(name))) || always.has(path);
      if (kept || ((!listed || listed.some((rule) => rule.test.test(path))) && !ignoredBy(inScope, path))) found.push({ path, size: stat.size, mode: stat.mode & 0o111 ? 0o755 : 0o644 });
    }
  };
  walk('', []);
  return found.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
};

const writeField = (header, offset, length, text) => header.set(encoder.encode(text).subarray(0, length), offset);
const octal = (value, length) => `${value.toString(8).padStart(length - 1, '0')}\0`;

const splitName = (path) => {
  if (encoder.encode(path).length <= 100) return { name: path, prefix: '' };
  for (let at = path.indexOf('/'); at !== -1; at = path.indexOf('/', at + 1)) {
    const prefix = path.slice(0, at);
    const name = path.slice(at + 1);
    if (encoder.encode(prefix).length <= 155 && encoder.encode(name).length <= 100) return { name, prefix };
  }
  return null;
};

const paxRecord = (key, value) => {
  const body = ` ${key}=${value}\n`;
  const size = encoder.encode(body).length;
  let length = size + String(size).length;
  if (String(length).length !== String(size).length) length = size + String(length).length;
  return encoder.encode(`${length}${body}`);
};

const header = ({ name, prefix = '', size, mode, type = '0', mtime = MTIME, owner = PORTABLE, linkpath = '' }) => {
  const block = new Uint8Array(BLOCK);
  writeField(block, 0, 100, name);
  writeField(block, 100, 8, octal(mode, 8));
  writeField(block, 108, 8, octal(owner.uid, 8));
  writeField(block, 116, 8, octal(owner.gid, 8));
  writeField(block, 124, 12, octal(size, 12));
  writeField(block, 136, 12, octal(mtime, 12));
  block.fill(32, 148, 156);
  writeField(block, 156, 1, type);
  writeField(block, 157, 100, linkpath);
  writeField(block, 257, 8, 'ustar\x0000');
  writeField(block, 265, 32, owner.uname);
  writeField(block, 297, 32, owner.gname);
  writeField(block, 345, 155, prefix);
  const sum = block.reduce((total, byte) => total + byte, 0);
  writeField(block, 148, 8, `${sum.toString(8).padStart(6, '0')}\0 `);
  return block;
};

const padded = (bytes) => {
  const block = new Uint8Array(Math.ceil(bytes.length / BLOCK) * BLOCK);
  block.set(bytes);
  return block;
};

export const tarOf = (entries, owner = PORTABLE) => {
  const chunks = [];
  for (const { path, data, mode, type, mtime, linkpath = '', owner: own = owner } of entries) {
    const split = splitName(path);
    const records = [...(split ? [] : [paxRecord('path', path)]), ...(encoder.encode(linkpath).length > 100 ? [paxRecord('linkpath', linkpath)] : [])];
    if (records.length) {
      const pax = Uint8Array.from(records.flatMap((record) => [...record]));
      chunks.push(header({ name: 'PaxHeader', size: pax.length, mode: 0o644, type: 'x' }), padded(pax));
    }
    chunks.push(header({ ...(split ?? { name: path.slice(-100) }), size: data.length, mode, type, mtime, owner: own, linkpath }), padded(data));
  }
  chunks.push(new Uint8Array(BLOCK * 2));
  const out = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
};

const gzip = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
const digest = async (algorithm, bytes) => new Uint8Array(await crypto.subtle.digest(algorithm, bytes));
const hex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const base64 = (bytes) => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
};

export const formatBytes = (bytes, space = true) => {
  const spacer = space ? ' ' : '';
  if (bytes < 1000) return `${bytes}${spacer}B`;
  if (bytes < 1e6) return `${(bytes / 1e3).toFixed(1)}${spacer}kB`;
  if (bytes < 1e9) return `${(bytes / 1e6).toFixed(1)}${spacer}MB`;
  return `${(bytes / 1e9).toFixed(1)}${spacer}GB`;
};

export const tarballName = (manifest) => `${manifest.name.replace(/^@/, '').replace(/\//g, '-')}-${manifest.version}.tgz`;

export const packDirectory = async (dir, manifest) => {
  const files = packList(dir, manifest);
  const entries = files.map((file) => ({ ...file, data: new Uint8Array(readFileSync(`${dir}/${file.path}`)) }));
  const tarball = await gzip(tarOf(entries.map((entry) => ({ ...entry, path: `package/${entry.path}` }))));
  return {
    tarball,
    summary: {
      id: `${manifest.name}@${manifest.version}`,
      name: manifest.name,
      version: manifest.version,
      size: tarball.length,
      unpackedSize: entries.reduce((total, entry) => total + entry.data.length, 0),
      shasum: hex(await digest('SHA-1', tarball)),
      integrity: `sha512-${base64(await digest('SHA-512', tarball))}`,
      filename: tarballName(manifest),
      files: entries.map(({ path, data, mode }) => ({ path, size: data.length, mode })),
      entryCount: entries.length,
      bundled: [],
    },
  };
};

export const packNotice = (summary) =>
  [
    '',
    `package: ${summary.id}`,
    'Tarball Contents',
    ...summary.files.map((file) => `${formatBytes(file.size, false)} ${file.path}`),
    'Tarball Details',
    `name: ${summary.name}`,
    `version: ${summary.version}`,
    `filename: ${summary.filename}`,
    `package size: ${formatBytes(summary.size)}`,
    `unpacked size: ${formatBytes(summary.unpackedSize)}`,
    `shasum: ${summary.shasum}`,
    `integrity: ${summary.integrity.slice(0, 20)}[...]${summary.integrity.slice(80)}`,
    `total files: ${summary.entryCount}`,
    '',
  ]
    .map((line) => `npm notice${line ? ` ${line}` : ''}\n`)
    .join('');

export const gitignoreFallback = (dir, manifest) => !Array.isArray(manifest.files) && !existsSync(`${dir}/.npmignore`) && existsSync(`${dir}/.gitignore`) && statSync(`${dir}/.gitignore`).isFile();

import { Buffer } from '../shims/buffer.js';
import { gunzip, tarEntries } from '../npm-tar.js';
import { posix } from 'gm-lib';
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from './disk.js';
import { problem } from './google.js';
import { gitTag } from './tree.js';

const { join, dirname } = posix;
const BLOCK = 512;
const LEFT_OUT = [/^objects\/pack$/, /\.lock$/, /^fsmonitor--daemon[^/]*$/];
const encoder = new TextEncoder();

const header = ({ name, size = 0, mode, mtime, type, link = '' }) => {
  const block = new Uint8Array(BLOCK);
  const put = (text, at, length) => block.set(encoder.encode(text).subarray(0, length), at);
  const octal = (value, at, length) => put(value.toString(8).padStart(length - 1, '0'), at, length);
  put(name, 0, 100);
  octal(mode, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(size, 124, 12);
  octal(mtime, 136, 12);
  put('        ', 148, 8);
  put(type, 156, 1);
  put(link, 157, 100);
  put('ustar\x0000', 257, 8);
  put(`${block.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0')}\x00 `, 148, 8);
  return block;
};

const padded = (bytes) => [bytes, new Uint8Array((BLOCK - (bytes.length % BLOCK)) % BLOCK)];
const record = (key, value) => {
  const body = encoder.encode(` ${key}=${value}\n`).length;
  let length = body + 1;
  while (String(length).length + body !== length) length = String(length).length + body;
  return `${length} ${key}=${value}\n`;
};

const member = ({ data = new Uint8Array(0), ...how }) => {
  const long = [['path', how.name], ['linkpath', how.link ?? '']].filter(([, value]) => encoder.encode(value).length > 100);
  const pax = long.length ? encoder.encode(long.map(([key, value]) => record(key, value)).join('')) : null;
  return [...(pax ? [header({ ...how, name: 'pax', link: '', type: 'x', size: pax.length }), ...padded(pax)] : []), header({ ...how, size: data.length }), ...padded(data)];
};

const membersOf = (folder, at = '') => readdirSync(join(folder, at)).sort().flatMap((name) => {
  const path = at ? `${at}/${name}` : name;
  if (LEFT_OUT.some((pattern) => pattern.test(path))) return [];
  const info = lstatSync(join(folder, path));
  const how = { name: `./${path}`, mode: info.mode & 0o777, mtime: Math.floor(info.mtimeMs / 1000) };
  if (info.isSymbolicLink()) return [member({ ...how, type: '2', link: readlinkSync(join(folder, path)) })];
  if (info.isDirectory()) return [member({ ...how, name: `${how.name}/`, type: '5' }), ...membersOf(folder, path)];
  return [member({ ...how, type: '0', data: readFileSync(join(folder, path)) })];
});

export const packGit = async (folder, file) => {
  const archive = new Blob([...membersOf(folder).flat(), new Uint8Array(BLOCK * 2)]);
  const packed = await new Response(archive.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().catch((error) => {
    throw problem('refused', `its history could not be packed: ${error.message}`);
  });
  writeFileSync(file, Buffer.from(packed));
};

const extract = async (file, folder) => {
  for (const { path, kind, mode, data, linkpath } of tarEntries(await gunzip(readFileSync(file)))) {
    const parts = path.split('/').filter((part) => part && part !== '.');
    if (parts.length === 0 || parts.includes('..')) continue;
    const target = join(folder, ...parts);
    mkdirSync(dirname(target), { recursive: true });
    if (kind === 'directory') mkdirSync(target, { recursive: true });
    else if (kind === 'symlink') symlinkSync(linkpath, target);
    else if (kind === 'file') {
      writeFileSync(target, data);
      if (mode & 0o111) chmodSync(target, mode & 0o777);
    }
  }
};

const addObjects = (from, to) => {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const [source, target] = [from, to].map((at) => join(at, entry.name));
    if (entry.isDirectory()) addObjects(source, target);
    else if (!existsSync(target)) writeFileSync(target, readFileSync(source));
  }
};

const opened = async (file, folder) => {
  const made = `${file}.git`;
  rmSync(made, { recursive: true, force: true });
  mkdirSync(join(made, 'objects'), { recursive: true });
  mkdirSync(join(folder, 'objects'), { recursive: true });
  await extract(file, made).catch((error) => {
    throw problem('refused', `its history could not be unpacked: ${error.message}`);
  });
  addObjects(join(made, 'objects'), join(folder, 'objects'));
  return made;
};

const swap = (folder, made, old) => {
  for (const name of new Set([folder, made].flatMap((at) => readdirSync(at)))) {
    if (name === 'objects') continue;
    if (existsSync(join(folder, name))) renameSync(join(folder, name), join(old, name));
    if (existsSync(join(made, name))) renameSync(join(made, name), join(folder, name));
  }
};

export const unpackGit = async (file, folder, tag) => {
  const made = await opened(file, folder);
  const tagOf = (at) => (existsSync(join(at, 'HEAD')) ? gitTag(at) : null);
  const [old, back] = ['old', 'back'].map((name) => join(made, 'objects', name));
  [old, back].forEach((at) => mkdirSync(at));
  const steady = !existsSync(join(folder, 'index.lock')) && tagOf(folder) === tag;
  if (steady) swap(folder, made, old);
  const whole = steady && tagOf(old) === tag;
  if (steady && !whole) swap(folder, old, back);
  rmSync(made, { recursive: true });
  if (!whole) throw problem('changed', 'it changed here while it was fetched');
};

const linesOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []);

const refsOf = (folder) => {
  const refs = new Map(linesOf(join(folder, 'packed-refs')).filter((line) => !/^[#^]/.test(line)).map((line) => line.split(' ').reverse()));
  const walk = (at) => {
    for (const entry of existsSync(join(folder, at)) ? readdirSync(join(folder, at), { withFileTypes: true }) : []) {
      const name = `${at}/${entry.name}`;
      if (entry.isDirectory()) walk(name);
      else if (entry.isFile() && !name.endsWith('.lock')) refs.set(name, linesOf(join(folder, name))[0] ?? '');
    }
  };
  walk('refs');
  const named = (prefix, strip) => [...refs].filter(([name, id]) => name.startsWith(prefix) && /^[0-9a-f]{40}$/.test(id)).sort(([a], [b]) => a.localeCompare(b)).map(([name, id]) => `${id} ${name.slice(strip)}`);
  const stashes = refs.has('refs/stash') ? linesOf(join(folder, 'logs/refs/stash')).map((line) => line.split(' ')[1]).reverse() : [];
  const [head = ''] = linesOf(join(folder, 'HEAD'));
  return [...named('refs/heads/', 'refs/heads/'.length), ...named('refs/tags/', 'refs/'.length), ...stashes.map((id, at) => `${id} stash-${at + 1}`), ...(/^[0-9a-f]{40}$/.test(head) ? [`${head} detached`] : [])];
};

const inIndex = (file, id) => {
  const bytes = readFileSync(file);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const second = view.getUint32(0) === 0xff744f63;
  const table = second ? 8 : 0;
  const first = parseInt(id.slice(0, 2), 16);
  const [from, to] = [first ? view.getUint32(table + (first - 1) * 4) : 0, view.getUint32(table + first * 4)];
  const [start, step, skip] = second ? [table + 1024, 20, 0] : [1024, 24, 4];
  for (let at = from; at < to; at += 1) {
    const offset = start + at * step + skip;
    if (bytes.toString('hex', offset, offset + 20) === id) return true;
  }
  return false;
};

const holds = (folder, id) => {
  if (existsSync(join(folder, 'objects', id.slice(0, 2), id.slice(2)))) return true;
  const packs = join(folder, 'objects/pack');
  return existsSync(packs) && readdirSync(packs).some((name) => name.endsWith('.idx') && inIndex(join(packs, name), id));
};

export const joinGit = async (file, folder, remote) => {
  const made = await opened(file, folder);
  const [theirs, ours] = [made, folder].map(refsOf);
  const known = new Set(ours.map((line) => line.replace(/ stash-\d+$/, ' stash')));
  for (const line of theirs.filter((one) => !known.has(one.replace(/ stash-\d+$/, ' stash')))) {
    const [id, name] = [line.slice(0, line.indexOf(' ')), line.slice(line.indexOf(' ') + 1)];
    if (!holds(folder, id)) throw problem('changed', `its other half has not arrived yet: ${id}`);
    const ref = join(folder, 'refs/remotes', remote, name);
    mkdirSync(dirname(ref), { recursive: true });
    writeFileSync(ref, `${id}\n`);
  }
  rmSync(made, { recursive: true });
};

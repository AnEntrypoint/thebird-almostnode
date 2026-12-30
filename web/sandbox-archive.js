import { packTar, unpackTar } from './vendor/file-tools/file-tools.js';
import { gunzip } from './npm-tar.js';
import { gzip, memberName } from './shell-archive.js';
import { whileRestoring } from './drive/restore.js';
import { WORK } from './drive/tree.js';
import { Buffer } from './shims/buffer.js';
import { DEFAULT_SANDBOX, freddieMount, sandboxId } from './shims/sandbox.js';
import { flushFs, hardLinksOf, holdsFolder, linkSync, listFolders, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, restoreMeta, rmSync, symlinkSync, writeFileSync } from './shims/fs.js';
import { posix } from 'gm-lib';

const FORMAT = 'thebird-sandbox';
const MANIFEST = 'thebird-sandbox.json';
const INTERNAL = '/.thebird';
const SYNC_STATE = `/workspace/${WORK}`;

const refusal = (message) => new Error(`sandbox: ${message}`);

const opencodePath = () => ['thebird-opencode', sandboxId()];
const RAW_PARTS = { freddie: () => [freddieMount()], opencode: opencodePath };

const directoryAt = async (names, create = false) => {
  let dir = await globalThis.navigator.storage.getDirectory();
  for (const name of names) {
    try {
      dir = await dir.getDirectoryHandle(name, { create });
    } catch (error) {
      if (error?.name === 'NotFoundError') return null;
      throw error;
    }
  }
  return dir;
};

const entry = (header, body) => ({ header: { uid: 1000, gid: 1000, uname: 'user', gname: 'user', size: body?.length ?? 0, ...header }, ...(body && { body }) });

const unlessGone = (error) => {
  if (error?.name !== 'NotFoundError') throw error;
};

const rawEntries = async (dir, prefix, out) => {
  for await (const [name, handle] of dir.entries()) {
    const path = `${prefix}/${name}`;
    if (handle.kind === 'directory') {
      out.push(entry({ name: `${path}/`, type: 'directory', mode: 0o755, mtime: new Date() }));
      await rawEntries(handle, path, out).catch(unlessGone);
      continue;
    }
    const read = await handle.getFile().then(async (file) => ({ file, bytes: new Uint8Array(await file.arrayBuffer()) })).catch(unlessGone);
    if (read) out.push(entry({ name: path, type: 'file', mode: 0o644, mtime: new Date(read.file.lastModified) }, read.bytes));
  }
};

const isMount = (path, mounts) => mounts.has(path);

const treeEntries = (directory, out, mounts, linked) => {
  for (const name of [...readdirSync(directory)].sort()) {
    const path = posix.join(directory, name);
    if (path === INTERNAL || path === SYNC_STATE || isMount(path, mounts)) continue;
    const info = lstatSync(path);
    const member = `files${path}`;
    const common = { mode: info.mode & 0o7777, mtime: info.mtime };
    if (info.isSymbolicLink()) out.push(entry({ ...common, name: member, type: 'symlink', linkname: readlinkSync(path) }));
    else if (info.isDirectory()) {
      out.push(entry({ ...common, name: `${member}/`, type: 'directory' }));
      treeEntries(path, out, mounts, linked);
    } else if (linked.has(path)) out.push(entry({ ...common, name: member, type: 'link', linkname: linked.get(path) }));
    else {
      if (info.nlink > 1) for (const other of hardLinksOf(path)) linked.set(other, member);
      out.push(entry({ ...common, name: member, type: 'file' }, new Uint8Array(readFileSync(path))));
    }
  }
};

export const exportSandbox = async ({ withOpencode = false } = {}) => {
  await flushFs();
  const members = [];
  const mounts = new Set(listFolders().map((folder) => folder.path));
  treeEntries('/', members, mounts, new Map());
  const parts = ['files'];
  for (const part of withOpencode ? ['freddie', 'opencode'] : ['freddie']) {
    const dir = await directoryAt(RAW_PARTS[part]());
    if (!dir) continue;
    await rawEntries(dir, part, members);
    parts.push(part);
  }
  const manifest = new TextEncoder().encode(`${JSON.stringify({ format: FORMAT, version: 1, created: new Date().toISOString(), sandbox: sandboxId(), parts }, null, 2)}\n`);
  const tar = await packTar([entry({ name: MANIFEST, type: 'file', mode: 0o644, mtime: new Date() }, manifest), ...members]);
  const sandbox = sandboxId();
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const name = `thebird-sandbox${sandbox === DEFAULT_SANDBOX ? '' : `-${sandbox}`}-${stamp}.tar.gz`;
  return { name, bytes: await gzip(tar), files: members.filter(({ header }) => header.type !== 'directory').length, parts, skipped: [...mounts] };
};

export const readSandbox = async (bytes) => {
  let entries;
  try {
    entries = await unpackTar(await gunzip(new Uint8Array(bytes)), { strict: true });
  } catch {
    throw refusal('this is not a sandbox export (a .tar.gz made by `sandbox export`)');
  }
  const first = entries.find(({ header }) => header.name === MANIFEST);
  let manifest = null;
  try {
    manifest = JSON.parse(new TextDecoder().decode(first?.data));
  } catch {}
  if (manifest?.format !== FORMAT || !Array.isArray(manifest.parts)) throw refusal('this is not a sandbox export (a .tar.gz made by `sandbox export`)');
  if (manifest.version !== 1) throw refusal(`this export has format version ${manifest.version}; this page reads version 1`);
  const members = [];
  for (const { header, data } of entries) {
    if (header.name === MANIFEST) continue;
    const name = memberName(header.name);
    const [part, ...rest] = (name ?? '').split('/');
    if (name === null || !manifest.parts.includes(part)) throw refusal(`the export holds an unexpected entry ${header.name}`);
    if (rest.length) members.push({ part, path: rest.join('/'), header, data: data ?? new Uint8Array(0) });
  }
  return { manifest, members };
};

const restoreRaw = async (part, members) => {
  const dir = await directoryAt(RAW_PARTS[part](), true);
  try {
    const held = [];
    for await (const name of dir.keys()) held.push(name);
    for (const name of held) await dir.removeEntry(name, { recursive: true });
    for (const { path, header, data } of members.filter((member) => member.part === part)) {
      const names = path.split('/');
      const leaf = header.type === 'directory' ? null : names.pop();
      let at = dir;
      for (const name of names) at = await at.getDirectoryHandle(name, { create: true });
      if (leaf === null) continue;
      const writable = await (await at.getFileHandle(leaf, { create: true })).createWritable();
      await writable.write(data);
      await writable.close();
    }
  } catch (error) {
    if (error?.name !== 'NoModificationAllowedError') throw error;
    throw refusal(`${part} is in use; close it (and other tabs of this sandbox), then import again`);
  }
};

const clearTree = (directory, mounts) => {
  for (const name of [...readdirSync(directory)]) {
    const path = posix.join(directory, name);
    if (path === INTERNAL || isMount(path, mounts)) continue;
    if (holdsFolder(path)) clearTree(path, mounts);
    else rmSync(path, { recursive: true, force: true });
  }
};

const restoreTree = (members, mounts) => {
  const under = (path) => [...mounts].some((mount) => path === mount || path.startsWith(`${mount}/`));
  const wanted = members.filter((member) => member.part === 'files').map((member) => ({ ...member, at: `/${member.path}` })).filter((member) => !under(member.at) && ![INTERNAL, SYNC_STATE].some((own) => member.at === own || member.at.startsWith(`${own}/`)));
  const times = [];
  for (const { at, header, data } of wanted) {
    if (header.type === 'symlink' || header.type === 'link') continue;
    if (header.type === 'directory') mkdirSync(at, { recursive: true });
    else {
      mkdirSync(posix.dirname(at), { recursive: true });
      writeFileSync(at, Buffer.from(data));
    }
    times.push({ path: at, mode: header.mode, mtimeMs: header.mtime?.getTime() ?? Date.now() });
  }
  for (const { at, header } of wanted) {
    if (header.type !== 'symlink' && header.type !== 'link') continue;
    mkdirSync(posix.dirname(at), { recursive: true });
    if (header.type === 'symlink') symlinkSync(header.linkname, at);
    else linkSync(`/${memberName(header.linkname).replace(/^files\//, '')}`, at);
  }
  restoreMeta(times);
  return wanted.filter(({ header }) => header.type !== 'directory').length;
};

export const importSandbox = async (bytes) => {
  const { manifest, members } = await readSandbox(bytes);
  return whileRestoring(() => replaceSandbox(manifest, members));
};

const replaceSandbox = async (manifest, members) => {
  for (const part of ['opencode', 'freddie']) if (manifest.parts.includes(part)) await restoreRaw(part, members);
  const mounts = new Set(listFolders().map((folder) => folder.path));
  clearTree('/', mounts);
  const files = restoreTree(members, mounts);
  mkdirSync('/workspace', { recursive: true });
  mkdirSync('/tmp', { recursive: true });
  await flushFs();
  return { files, parts: manifest.parts, created: manifest.created, kept: [...mounts] };
};

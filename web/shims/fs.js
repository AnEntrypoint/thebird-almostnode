import { Buffer } from './buffer.js';
import { posix } from 'gm-lib';
import { workspaceMount } from './sandbox.js';
import { forgetFolder, saveFolder, savedFolders } from './folder-store.js';

export const MOUNT = workspaceMount();
const LINKS_FILE = '/.thebird/links.json';
const ATTR_FILE = '/.thebird/attrs.json';
const MAX_LINKS = 40;
const files = new Map();
const dirs = new Set(['/']);
const links = new Map();
const attrs = new Map();
const meta = new Map();
const dirty = new Map();
const revisions = new Map();
const timed = new Set();
const inos = new Map();
const ctimes = new Map();
const renamed = new Map();
const changeListeners = new Set();
const INO_BASE = Math.floor(Math.random() * 2 ** 31) * 2 ** 21;
let inoCount = 0;
let lastStamp = 0;
let revision = 0;
const fds = new Map();
let nextFd = 3;
let root = null;
const folders = new Map();
const waiting = new Map();
const replaced = new Set();
const writeFailures = [];

function fail(code, syscall, path, message) {
  const err = new Error(`${code}: ${message}, ${syscall} '${path}'`);
  err.code = code;
  err.syscall = syscall;
  err.path = path;
  return err;
}

function norm(path) {
  return posix.resolve('/', String(path));
}

function resolvePath(path, followLast = true, depth = 0) {
  const parts = norm(path).split('/').filter(Boolean);
  let current = '/';
  for (let i = 0; i < parts.length; i++) {
    const next = posix.join(current, parts[i]);
    const target = links.get(next);
    if (target !== undefined && (followLast || i < parts.length - 1)) {
      if (depth >= MAX_LINKS) throw fail('ELOOP', 'open', norm(path), 'too many levels of symbolic links');
      return resolvePath(posix.join(posix.resolve(current, target), ...parts.slice(i + 1)), followLast, depth + 1);
    }
    current = next;
  }
  return current;
}

function inoOf(path) {
  let ino = inos.get(path);
  if (ino === undefined) inos.set(path, (ino = INO_BASE + ++inoCount));
  return ino;
}

function forgetInos(path) {
  const prefix = path + '/';
  for (const key of [...inos.keys()]) if (key === path || key.startsWith(prefix)) inos.delete(key);
}

function moveInos(source, target) {
  const prefix = source + '/';
  const moved = [...inos].filter(([key]) => key === source || key.startsWith(prefix));
  forgetInos(target);
  for (const [key, ino] of moved) {
    inos.delete(key);
    inos.set(target + key.slice(source.length), ino);
  }
}

function changed(path) {
  ctimes.set(path, (lastStamp = Math.max(Date.now(), lastStamp + 0.001)));
  for (const listener of changeListeners) listener(path);
}

function mark(path, op) {
  if (op === 'write' && dirty.get(path) === 'delete') replaced.add(path);
  dirty.set(path, op);
  revisions.set(path, ++revision);
  changed(path);
}

export function onChange(listener) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

export function openPaths() {
  return new Set([...fds.values()].map(({ path }) => path));
}

export function currentRevision() {
  return revision;
}

export function changedSince(since) {
  const changed = [];
  for (const [path, rev] of revisions) if (rev > since) changed.push(path);
  return changed;
}

export function listFiles() {
  return [...files.keys()];
}

export function listDirs() {
  return [...dirs];
}

function markTree(path, op) {
  for (const file of files.keys()) if (file === path || file.startsWith(path + '/')) mark(file, op);
  for (const dir of dirs) if (dir === path || dir.startsWith(path + '/')) mark(dir, op);
}

function ensureParent(path, syscall) {
  const parent = resolvePath(posix.dirname(path));
  if (!dirs.has(parent)) throw fail('ENOENT', syscall, path, 'no such file or directory');
}

function saveLinks() {
  if (!dirs.has('/.thebird')) addDir('/.thebird');
  files.set(LINKS_FILE, Buffer.from(JSON.stringify([...links])));
  touch(LINKS_FILE);
  mark(LINKS_FILE, 'write');
}

function removeLinks(path) {
  const prefix = path + '/';
  let removed = false;
  for (const link of [...links.keys()]) {
    if (link === path || link.startsWith(prefix)) {
      links.delete(link);
      meta.delete(link);
      changed(link);
      removed = true;
    }
  }
  if (removed) saveLinks();
}

function saveAttrs() {
  if (!dirs.has('/.thebird')) addDir('/.thebird');
  files.set(ATTR_FILE, Buffer.from(JSON.stringify([...attrs])));
  meta.set(ATTR_FILE, { mtimeMs: Date.now() });
  mark(ATTR_FILE, 'write');
}

function touch(path) {
  meta.set(path, { mtimeMs: Date.now() });
  const attr = attrs.get(path);
  if (attr?.mtimeMs !== undefined) {
    delete attr.mtimeMs;
    saveAttrs();
  }
  changed(path);
}

function touchDir(path) {
  if (!dirs.has(path)) return;
  touch(path);
  timed.add(path);
}

function touchParent(path) {
  touchDir(posix.dirname(path));
}

let creationMask = 0o22;

export function umaskSync(mask) {
  const previous = creationMask;
  if (mask !== undefined) creationMask = mask & 0o777;
  return previous;
}

function created(path, full) {
  if (creationMask === 0o22 || path === '/.thebird' || path.startsWith('/.thebird/')) return;
  attrs.set(path, { ...attrs.get(path), mode: full & ~creationMask });
  saveAttrs();
}

function addDir(path) {
  dirs.add(path);
  created(path, 0o777);
  touchDir(path);
  touchParent(path);
  mark(path, 'write');
}

function holdDirs(path, mtimeMs) {
  const parts = path.split('/').filter(Boolean);
  for (let at = 1; at <= parts.length; at++) {
    const dir = '/' + parts.slice(0, at).join('/');
    if (dirs.has(dir)) continue;
    dirs.add(dir);
    meta.set(dir, { mtimeMs });
  }
}

export function touchSync(path, access = true, modify = true) {
  if (modify) touch(path);
  if (access) touchAccess(path);
}

function touchAccess(path) {
  attrs.set(path, { ...(attrs.get(path) ?? {}), atimeMs: Date.now() });
  saveAttrs();
}

function forgetAttrs(path) {
  const prefix = path + '/';
  let removed = false;
  for (const key of [...attrs.keys()]) {
    if (key === path || key.startsWith(prefix)) {
      attrs.delete(key);
      removed = true;
    }
  }
  if (removed) saveAttrs();
}

function hardMembers(path) {
  const id = attrs.get(path)?.hard;
  if (id === undefined) return [path];
  return [...attrs].filter(([, value]) => value.hard === id).map(([member]) => member);
}

function storeBytes(path, bytes) {
  for (const member of hardMembers(path)) {
    files.set(member, bytes);
    if (member !== path) {
      mark(member, 'write');
      touch(member);
    }
  }
}

function replaceAttrs(source, target) {
  if (source === target) return;
  forgetAttrs(target);
  const prefix = source + '/';
  let moved = false;
  for (const key of [...attrs.keys()]) {
    if (key === source || key.startsWith(prefix)) {
      attrs.set(target + key.slice(source.length), attrs.get(key));
      attrs.delete(key);
      moved = true;
    }
  }
  if (moved) saveAttrs();
}

function bytesFrom(data, encoding) {
  if (typeof data === 'string') return Buffer.from(data, encoding);
  return Buffer.from(data);
}

function folderOf(path) {
  for (const [at, folder] of folders) if (path === at || path.startsWith(at + '/')) return { at, folder };
  return null;
}

export function holdsFolder(path) {
  const target = norm(path);
  const prefix = target === '/' ? '/' : target + '/';
  return [...folders.keys()].some((at) => at === target || at.startsWith(prefix));
}

const busy = (syscall, path) => fail('EBUSY', syscall, path, 'a folder from your computer is connected here; run `folder close` first');

function plainMode(path) {
  const bytes = files.get(path);
  return bytes[0] === 0x23 && bytes[1] === 0x21 && folderOf(path) ? 0o755 : 0o644;
}

function statOf(path) {
  if (files.has(path)) {
    const info = meta.get(path) ?? { mtimeMs: Date.now() };
    const attr = attrs.get(path) ?? {};
    return {
      size: files.get(path).byteLength,
      mode: 0o100000 | (attr.mode ?? plainMode(path)),
      ino: inoOf(path),
      nlink: hardMembers(path).length,
      dev: 0,
      uid: attr.uid ?? 1000,
      gid: attr.gid ?? 1000,
      mtimeMs: info.mtimeMs,
      ctimeMs: ctimes.get(path) ?? info.mtimeMs,
      atimeMs: attr.atimeMs ?? info.mtimeMs,
      mtime: new Date(info.mtimeMs),
      ctime: new Date(ctimes.get(path) ?? info.mtimeMs),
      atime: new Date(attr.atimeMs ?? info.mtimeMs),
      isFile: () => true,
      isDirectory: () => false,
      isSymbolicLink: () => false,
    };
  }
  if (dirs.has(path)) {
    const attr = attrs.get(path) ?? {};
    const mtimeMs = attr.mtimeMs ?? meta.get(path)?.mtimeMs ?? 0;
    return {
      size: 0,
      mode: 0o40000 | (attr.mode ?? 0o755),
      ino: inoOf(path),
      nlink: 1,
      dev: 0,
      uid: attr.uid ?? 1000,
      gid: attr.gid ?? 1000,
      mtimeMs,
      ctimeMs: ctimes.get(path) ?? mtimeMs,
      atimeMs: attr.atimeMs ?? mtimeMs,
      mtime: new Date(mtimeMs),
      ctime: new Date(ctimes.get(path) ?? mtimeMs),
      atime: new Date(attr.atimeMs ?? mtimeMs),
      isFile: () => false,
      isDirectory: () => true,
      isSymbolicLink: () => false,
    };
  }
  return null;
}

function linkStat(path) {
  const info = meta.get(path) ?? { mtimeMs: 0 };
  const attr = attrs.get(path) ?? {};
  return {
    size: links.get(path).length,
    mode: 0o120000 | (attr.mode ?? 0o777),
    ino: inoOf(path),
    nlink: 1,
    dev: 0,
    uid: attr.uid ?? 1000,
    gid: attr.gid ?? 1000,
    mtimeMs: info.mtimeMs,
    ctimeMs: ctimes.get(path) ?? info.mtimeMs,
    atimeMs: attr.atimeMs ?? info.mtimeMs,
    mtime: new Date(info.mtimeMs),
    ctime: new Date(ctimes.get(path) ?? info.mtimeMs),
    atime: new Date(attr.atimeMs ?? info.mtimeMs),
    isFile: () => false,
    isDirectory: () => false,
    isSymbolicLink: () => true,
  };
}

function childrenOf(path) {
  const prefix = path === '/' ? '/' : path + '/';
  const names = new Map();
  for (const file of files.keys()) if (file.startsWith(prefix)) names.set(file.slice(prefix.length).split('/')[0], 'file');
  for (const dir of dirs) if (dir !== path && dir.startsWith(prefix)) names.set(dir.slice(prefix.length).split('/')[0], 'dir');
  for (const link of links.keys()) if (link.startsWith(prefix)) {
    const rest = link.slice(prefix.length);
    if (rest && !rest.includes('/')) names.set(rest, 'link');
  }
  for (const [name, kind] of [...names]) {
    const full = prefix + name;
    if (links.has(full)) names.set(name, 'link');
    else if (files.has(full)) names.set(name, 'file');
    else if (dirs.has(full)) names.set(name, 'dir');
    else names.set(name, kind);
  }
  return [...names].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

export function existsSync(path) {
  const target = resolvePath(path);
  return files.has(target) || dirs.has(target);
}

export function readFileSync(path, options) {
  const target = resolvePath(path);
  const encoding = typeof options === 'string' ? options : options?.encoding;
  if (dirs.has(target)) throw fail('EISDIR', 'read', target, 'illegal operation on a directory');
  if (!files.has(target)) throw fail('ENOENT', 'open', target, 'no such file or directory');
  const bytes = Buffer.from(files.get(target));
  return encoding ? bytes.toString(encoding) : bytes;
}

export function writeFileSync(path, data, options) {
  const target = resolvePath(path);
  const flag = typeof options === 'object' ? options?.flag ?? 'w' : 'w';
  const encoding = typeof options === 'string' ? options : options?.encoding;
  if (dirs.has(target)) throw fail('EISDIR', 'open', target, 'illegal operation on a directory');
  if (flag.includes('x') && files.has(target)) throw fail('EEXIST', 'open', target, 'file already exists');
  ensureParent(target, 'open');
  const fresh = !files.has(target);
  if (fresh) touchParent(target);
  storeBytes(target, bytesFrom(data, encoding));
  if (fresh) created(target, 0o666);
  touch(target);
  mark(target, 'write');
}

export function appendFileSync(path, data, options) {
  const target = resolvePath(path);
  const encoding = typeof options === 'string' ? options : options?.encoding;
  const previous = files.get(target) ?? Buffer.alloc(0);
  const next = Buffer.concat([previous, bytesFrom(data, encoding)]);
  if (dirs.has(target)) throw fail('EISDIR', 'open', target, 'illegal operation on a directory');
  ensureParent(target, 'open');
  const fresh = !files.has(target);
  if (fresh) touchParent(target);
  storeBytes(target, next);
  if (fresh) created(target, 0o666);
  touch(target);
  mark(target, 'write');
}

export function mkdirSync(path, options) {
  const target = options?.recursive ? resolvePath(path) : resolvePath(path, false);
  if (options?.recursive) {
    let first;
    const parts = target.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current += '/' + part;
      if (files.has(current)) throw fail('ENOTDIR', 'mkdir', target, 'not a directory');
      if (!dirs.has(current)) {
        addDir(current);
        first ??= current;
      }
    }
    return first;
  }
  if (dirs.has(target) || files.has(target) || links.has(target)) throw fail('EEXIST', 'mkdir', target, 'file already exists');
  ensureParent(target, 'mkdir');
  addDir(target);
  return undefined;
}

export function readdirSync(path, options) {
  const target = resolvePath(path);
  if (files.has(target)) throw fail('ENOTDIR', 'scandir', target, 'not a directory');
  if (!dirs.has(target)) throw fail('ENOENT', 'scandir', target, 'no such file or directory');
  const entries = childrenOf(target);
  if (options?.withFileTypes) {
    return entries.map(([name, kind]) => ({ name, isFile: () => kind === 'file', isDirectory: () => kind === 'dir', isSymbolicLink: () => kind === 'link' }));
  }
  return entries.map(([name]) => name);
}

export function statSync(path, options) {
  const info = statOf(resolvePath(path));
  if (!info) {
    if (options?.throwIfNoEntry === false) return undefined;
    throw fail('ENOENT', 'stat', norm(path), 'no such file or directory');
  }
  return info;
}

export function lstatSync(path, options) {
  const target = resolvePath(path, false);
  if (links.has(target)) return linkStat(target);
  return statSync(target, options);
}

export function setAttrSync(path, follow, attr, value) {
  const target = resolvePath(path, follow);
  if (!files.has(target) && !dirs.has(target) && !links.has(target)) return -1;
  if (!['mode', 'uid', 'gid', 'atime', 'mtime'].includes(attr)) return -1;
  for (const member of hardMembers(target)) {
    const next = { ...(attrs.get(member) ?? {}) };
    if (attr === 'mode') next.mode = value & 0o7777;
    if (attr === 'uid') next.uid = value;
    if (attr === 'gid') next.gid = value;
    if (attr === 'atime') next.atimeMs = value;
    if (attr === 'mtime') {
      next.mtimeMs = value;
      meta.set(member, { mtimeMs: value });
      if (dirs.has(member)) timed.add(member);
    }
    attrs.set(member, next);
    changed(member);
  }
  saveAttrs();
  return 0;
}

export const hardLinksOf = (path) => hardMembers(norm(path));

export function identityOf(path, follow) {
  const target = resolvePath(path, follow);
  const hard = attrs.get(target)?.hard;
  return hard === undefined ? target : `hard:${hard}`;
}

export function restoreMeta(entries) {
  for (const { path, mode, mtimeMs } of entries) {
    const target = norm(path);
    if (!files.has(target) && !dirs.has(target)) continue;
    const next = { ...(attrs.get(target) ?? {}), mtimeMs };
    if (mode !== undefined) next.mode = mode & 0o7777;
    meta.set(target, { mtimeMs });
    if (dirs.has(target)) {
      timed.add(target);
      mark(target, 'write');
    }
    attrs.set(target, next);
    changed(target);
  }
  saveAttrs();
}

export function linkSync(existing, path) {
  const source = resolvePath(existing, false);
  if (dirs.has(source)) throw fail('EPERM', 'link', norm(existing), 'operation not permitted');
  if (!files.has(source)) throw fail('ENOENT', 'link', norm(existing), 'no such file or directory');
  const target = resolvePath(path, false);
  if (files.has(target) || dirs.has(target) || links.has(target)) throw fail('EEXIST', 'link', norm(path), 'file already exists');
  ensureParent(target, 'link');
  const id = attrs.get(source)?.hard ?? Math.max(0, ...[...attrs.values()].map((value) => value.hard ?? 0)) + 1;
  attrs.set(source, { ...(attrs.get(source) ?? {}), hard: id });
  attrs.set(target, { ...(attrs.get(source) ?? {}), hard: id, mtimeMs: undefined });
  files.set(target, files.get(source));
  inos.set(target, inoOf(source));
  touch(target);
  touchParent(target);
  mark(target, 'write');
  saveAttrs();
}

export function readlinkSync(path) {
  const target = resolvePath(path, false);
  if (links.has(target)) return links.get(target);
  if (!existsSync(target)) throw fail('ENOENT', 'readlink', target, 'no such file or directory');
  throw fail('EINVAL', 'readlink', target, 'invalid argument');
}

export function symlinkSync(target, path) {
  const link = resolvePath(path, false);
  if (files.has(link) || dirs.has(link) || links.has(link)) throw fail('EEXIST', 'symlink', link, 'file already exists');
  ensureParent(link, 'symlink');
  links.set(link, String(target));
  touch(link);
  touchParent(link);
  saveLinks();
}

export function realpathSync(path) {
  const target = resolvePath(path);
  if (!existsSync(target)) throw fail('ENOENT', 'realpath', target, 'no such file or directory');
  return target;
}

export function rmSync(path, options) {
  const node = resolvePath(path, false);
  if (links.has(node)) {
    links.delete(node);
    meta.delete(node);
    inos.delete(node);
    changed(node);
    touchParent(node);
    saveLinks();
    return;
  }
  const target = node;
  if (holdsFolder(target)) throw busy('rm', target);
  if (!existsSync(target)) {
    if (options?.force) return;
    throw fail('ENOENT', 'rm', target, 'no such file or directory');
  }
  if (files.has(target)) {
    files.delete(target);
    meta.delete(target);
    inos.delete(target);
    mark(target, 'delete');
    forgetAttrs(target);
    touchParent(target);
    return;
  }
  const hasChildren = childrenOf(target).length > 0;
  if (hasChildren && !options?.recursive) throw fail('ENOTEMPTY', 'rm', target, 'directory not empty');
  markTree(target, 'delete');
  const prefix = target + '/';
  for (const file of [...files.keys()]) if (file.startsWith(prefix)) {
    files.delete(file);
    meta.delete(file);
  }
  for (const dir of [...dirs]) if (dir === target || dir.startsWith(prefix)) {
    dirs.delete(dir);
    meta.delete(dir);
    timed.delete(dir);
  }
  forgetAttrs(target);
  removeLinks(target);
  forgetInos(target);
  touchParent(target);
}

export function unlinkSync(path) {
  const target = resolvePath(path, false);
  if (links.has(target)) {
    links.delete(target);
    meta.delete(target);
    inos.delete(target);
    changed(target);
    forgetAttrs(target);
    touchParent(target);
    saveLinks();
    return;
  }
  if (!files.has(target)) throw fail('ENOENT', 'unlink', target, 'no such file or directory');
  files.delete(target);
  meta.delete(target);
  inos.delete(target);
  forgetAttrs(target);
  touchParent(target);
  mark(target, 'delete');
}

function refuseRename(source, target) {
  const refuse = (code, message) => { throw fail(code, 'rename', source, message); };
  if (!dirs.has(source)) return dirs.has(target) ? refuse('EISDIR', 'illegal operation on a directory') : undefined;
  if (files.has(target) || links.has(target)) return refuse('ENOTDIR', 'not a directory');
  if (target.startsWith(`${source}/`)) return refuse('EINVAL', 'invalid argument');
  if (dirs.has(target) && readdirSync(target).length) return refuse('ENOTEMPTY', 'directory not empty');
  return undefined;
}

export function renameSync(from, to) {
  const source = resolvePath(from, false);
  const target = resolvePath(to, false);
  if (holdsFolder(source)) throw busy('rename', source);
  if (holdsFolder(target)) throw busy('rename', target);
  const held = links.has(source) || files.has(source) || dirs.has(source);
  if (held && source === target) return;
  if (held) refuseRename(source, target);
  if (links.has(source)) {
    ensureParent(target, 'rename');
    replaceAttrs(source, target);
    const value = links.get(source);
    const info = meta.get(source);
    links.delete(source);
    meta.delete(source);
    if (files.delete(target)) mark(target, 'delete');
    moveInos(source, target);
    links.set(target, value);
    meta.set(target, info ?? { mtimeMs: Date.now() });
    changed(source);
    changed(target);
    touchParent(source);
    touchParent(target);
    saveLinks();
    return;
  }
  if (!existsSync(source)) throw fail('ENOENT', 'rename', source, 'no such file or directory');
  ensureParent(target, 'rename');
  replaceAttrs(source, target);
  if (links.delete(target)) saveLinks();
  touchParent(source);
  touchParent(target);
  moveInos(source, target);
  if (files.has(source)) {
    files.set(target, files.get(source));
    meta.set(target, meta.get(source) ?? { mtimeMs: Date.now() });
    files.delete(source);
    meta.delete(source);
    cameFrom(source, target);
    mark(source, 'delete');
    mark(target, 'write');
    return;
  }
  const prefix = source + '/';
  const moved = [...files.keys()].filter((file) => file.startsWith(prefix));
  const stamps = [...moved, ...[...dirs].filter((dir) => dir.startsWith(prefix))].map((path) => [target + path.slice(source.length), ctimes.get(path) ?? meta.get(path)?.mtimeMs]);
  for (const file of moved) {
    const next = target + file.slice(source.length);
    files.set(next, files.get(file));
    meta.set(next, meta.get(file) ?? { mtimeMs: Date.now() });
    files.delete(file);
    meta.delete(file);
    cameFrom(file, next);
    mark(file, 'delete');
  }
  for (const dir of [...dirs]) if (dir === source || dir.startsWith(prefix)) {
    const next = target + dir.slice(source.length);
    dirs.delete(dir);
    dirs.add(next);
    meta.set(next, meta.get(dir) ?? { mtimeMs: Date.now() });
    meta.delete(dir);
    timed.delete(dir);
    timed.add(next);
    cameFrom(dir, next);
    mark(dir, 'delete');
  }
  let relinked = false;
  for (const link of [...links.keys()]) if (link.startsWith(prefix)) {
    const value = links.get(link);
    links.delete(link);
    links.set(target + link.slice(source.length), value);
    relinked = true;
  }
  if (relinked) saveLinks();
  dirs.add(target);
  for (const file of files.keys()) if (file === target || file.startsWith(target + '/')) mark(file, 'write');
  for (const dir of dirs) if (dir === target || dir.startsWith(target + '/')) mark(dir, 'write');
  for (const [path, stamp] of stamps) ctimes.set(path, stamp);
}

function cameFrom(source, target) {
  renamed.set(target, renamed.get(source) ?? source);
  renamed.delete(source);
}

export function openSync(path, flags = 'r') {
  const target = resolvePath(path);
  if (flags.startsWith('r') && !files.has(target)) throw fail('ENOENT', 'open', target, 'no such file or directory');
  if (dirs.has(target)) throw fail('EISDIR', 'open', target, 'illegal operation on a directory');
  if (!files.has(target)) {
    ensureParent(target, 'open');
    touchParent(target);
    storeBytes(target, Buffer.alloc(0));
    created(target, 0o666);
    touch(target);
    mark(target, 'write');
  }
  if (flags.startsWith('w')) {
    storeBytes(target, Buffer.alloc(0));
    mark(target, 'write');
  }
  const fd = nextFd++;
  fds.set(fd, { path: target, append: flags.startsWith('a'), position: 0 });
  return fd;
}

export function readSync(fd, buffer, offset = 0, length = buffer.byteLength - offset, position = null) {
  const handle = fds.get(fd);
  if (!handle) throw fail('EBADF', 'read', String(fd), 'bad file descriptor');
  const source = files.get(handle.path) ?? Buffer.alloc(0);
  const start = position ?? handle.position;
  const count = Math.max(0, Math.min(length, source.byteLength - start));
  buffer.set(source.subarray(start, start + count), offset);
  if (position === null) handle.position += count;
  return count;
}

export function writeSync(fd, data, ...rest) {
  const handle = fds.get(fd);
  if (!handle) throw fail('EBADF', 'write', String(fd), 'bad file descriptor');
  const bytes = bytesFrom(data, typeof rest[0] === 'string' ? rest[0] : undefined);
  const previous = files.get(handle.path) ?? Buffer.alloc(0);
  const at = handle.append ? previous.byteLength : handle.position;
  const next = Buffer.alloc(Math.max(previous.byteLength, at + bytes.byteLength));
  next.set(previous);
  next.set(bytes, at);
  storeBytes(handle.path, next);
  touch(handle.path);
  mark(handle.path, 'write');
  if (!handle.append) handle.position = at + bytes.byteLength;
  return bytes.byteLength;
}

export function writeAtSync(fd, data, position) {
  const handle = fds.get(fd);
  if (!handle) throw fail('EBADF', 'write', String(fd), 'bad file descriptor');
  const bytes = bytesFrom(data);
  const previous = files.get(handle.path) ?? Buffer.alloc(0);
  const end = position + bytes.byteLength;
  const next = end > previous.byteLength ? Buffer.alloc(end) : previous;
  if (next !== previous) next.set(previous);
  next.set(bytes, position);
  storeBytes(handle.path, next);
  touch(handle.path);
  mark(handle.path, 'write');
  return bytes.byteLength;
}

export function truncateSync(fd, size) {
  const handle = fds.get(fd);
  if (!handle) throw fail('EBADF', 'ftruncate', String(fd), 'bad file descriptor');
  const previous = files.get(handle.path) ?? Buffer.alloc(0);
  const next = Buffer.alloc(size);
  next.set(previous.subarray(0, size));
  storeBytes(handle.path, next);
  touch(handle.path);
  mark(handle.path, 'write');
}

export function rmdirSync(path) {
  rmSync(path);
}

export function closeSync(fd) {
  fds.delete(fd);
}

export function mkdtempSync(prefix) {
  const suffix = Math.random().toString(36).slice(2, 8);
  const target = norm(prefix + suffix);
  mkdirSync(target, { recursive: true });
  return target;
}

export function watch() {
  return { close() {}, on() { return this; }, once() { return this; } };
}

const unlessMissing = (error) => {
  if (error?.name === 'NotFoundError' || error?.name === 'TypeMismatchError') return null;
  throw error;
};

const stampOf = (file) => `${file.size}:${file.lastModified}`;

function diskPlace(path) {
  const under = folderOf(path);
  const parts = (under ? path.slice(under.at.length) : path).split('/').filter(Boolean);
  return { under, parts, base: under ? under.folder.handle : root };
}

async function parentHandle(base, parts) {
  let dir = base;
  for (const part of parts.slice(0, -1)) {
    if (dir !== null) dir = await dir.getDirectoryHandle(part).catch(unlessMissing);
  }
  return dir;
}

const madeIn = (folder, kind, name) => folder[kind](name, { create: true });

const entryOf = (folder, kind, name) => madeIn(folder, kind, name).catch(async (error) => {
  if (error.name !== 'TypeMismatchError') throw error;
  await folder.removeEntry(name, { recursive: true });
  return madeIn(folder, kind, name);
});

function saveOrder(pending) {
  const written = new Set(pending.filter(([path, op]) => op !== 'delete' && folderOf(path)).map(([path]) => path.toLowerCase()));
  const rank = ([path, op]) => (op !== 'delete' ? 1 : written.has(path.toLowerCase()) ? 0 : 2);
  return pending.sort((a, b) => rank(a) - rank(b));
}

async function writeOne(path, op) {
  const { under, parts, base } = diskPlace(path);
  if (!parts.length) return;
  if (op === 'delete') {
    const dir = await parentHandle(base, parts);
    if (dir) await dir.removeEntry(parts.at(-1), { recursive: true }).catch(unlessMissing);
    under?.folder.stamps.delete(path);
    return;
  }
  const open = under ? madeIn : entryOf;
  if (dirs.has(path)) {
    let dir = base;
    for (const part of parts) dir = await open(dir, 'getDirectoryHandle', part);
    return;
  }
  if (!files.has(path)) return;
  const bytes = files.get(path);
  let dir = base;
  for (const part of parts.slice(0, -1)) dir = await open(dir, 'getDirectoryHandle', part);
  const handle = await open(dir, 'getFileHandle', parts.at(-1));
  const writable = await handle.createWritable();
  await writable.write(bytes);
  await writable.close();
  if (under) under.folder.stamps.set(path, stampOf(await handle.getFile()));
}

async function clearOtherKind(path) {
  const { parts, base } = diskPlace(path);
  const dir = parts.length ? await parentHandle(base, parts) : null;
  if (!dir) return;
  const name = parts.at(-1);
  try {
    await (dirs.has(path) ? dir.getDirectoryHandle(name) : dir.getFileHandle(name));
  } catch (error) {
    if (error?.name === 'TypeMismatchError') await dir.removeEntry(name, { recursive: true });
  }
}

function dropPath(path) {
  const prefix = path + '/';
  for (const file of [...files.keys()]) if (file === path || file.startsWith(prefix)) {
    files.delete(file);
    meta.delete(file);
    inos.delete(file);
    revisions.set(file, ++revision);
    changed(file);
  }
  for (const dir of [...dirs]) if (dir === path || dir.startsWith(prefix)) {
    dirs.delete(dir);
    meta.delete(dir);
    inos.delete(dir);
    timed.delete(dir);
    revisions.set(dir, ++revision);
    changed(dir);
  }
}

const sameBytes = (left, right) => left.byteLength === right.byteLength && left.every((byte, at) => byte === right[at]);

async function scanFolder(folder, from, handle, deep = true) {
  const seen = new Set([from]);
  const skipped = [];
  const walk = async (handle, prefix) => {
    for await (const [name, entry] of handle.entries()) {
      const full = `${prefix}/${name}`;
      seen.add(full);
      if (dirty.has(full)) {
        if (deep && dirty.get(full) !== 'delete' && entry.kind === 'directory') await walk(entry, full).catch(unlessMissing);
        continue;
      }
      if (entry.kind === 'directory') {
        if (files.has(full)) dropPath(full);
        if (!dirs.has(full)) {
          dirs.add(full);
          meta.set(full, { mtimeMs: Date.now() });
          revisions.set(full, ++revision);
          changed(full);
        }
        if (deep) await walk(entry, full).catch(unlessMissing);
        continue;
      }
      try {
        const file = await entry.getFile();
        if (folder.stamps.get(full) === stampOf(file) && files.has(full)) continue;
        const bytes = Buffer.from(await file.arrayBuffer());
        folder.stamps.set(full, stampOf(file));
        const held = files.get(full);
        if (held && sameBytes(held, bytes)) continue;
        if (dirs.has(full)) dropPath(full);
        files.set(full, bytes);
        meta.set(full, { mtimeMs: file.lastModified });
        revisions.set(full, ++revision);
        changed(full);
      } catch (error) {
        skipped.push(`${full}: ${error.message}`);
      }
    }
  };
  await walk(handle, from);
  const listed = (path) => path.startsWith(from + '/') && (deep || !path.slice(from.length + 1).includes('/'));
  const gone = (path) => listed(path) && !seen.has(path) && !dirty.has(path);
  const unsaved = (dir) => [...dirty.keys()].some((path) => path.startsWith(dir + '/'));
  for (const file of [...files.keys()]) if (gone(file)) dropPath(file);
  for (const dir of [...dirs].sort((a, b) => b.length - a.length)) if (gone(dir) && !unsaved(dir)) dropPath(dir);
  return skipped;
}

const permissionOf = async (handle) => (handle.queryPermission ? handle.queryPermission({ mode: 'readwrite' }) : 'granted');

const occupied = (path) => files.has(path) || links.has(path) || (dirs.has(path) && childrenOf(path).length > 0);

async function connect(at, handle) {
  const folder = { handle, stamps: new Map() };
  mkdirSync(posix.dirname(at), { recursive: true });
  folders.set(at, folder);
  dirs.add(at);
  meta.set(at, { mtimeMs: Date.now() });
  changed(at);
  touchParent(at);
  try {
    const skipped = await scanFolder(folder, at, handle);
    waiting.delete(at);
    return skipped;
  } catch (error) {
    folders.delete(at);
    dropPath(at);
    throw error;
  }
}

async function restoreFolders() {
  for (const { path, handle } of await savedFolders(MOUNT)) {
    if (folders.has(path)) continue;
    const hold = (reason) => waiting.set(path, { handle, reason });
    if ((await permissionOf(handle)) !== 'granted') hold('needs permission');
    else if (occupied(path)) hold('something in the sandbox is in the way');
    else await connect(path, handle).catch((error) => hold(error.message));
  }
}

function release(at) {
  waiting.delete(at);
  if (!folders.delete(at)) return;
  dropPath(at);
  for (const path of [...dirty.keys()]) if (path === at || path.startsWith(at + '/')) dirty.delete(path);
  forgetAttrs(at);
  removeLinks(at);
  touchParent(at);
}

async function followSavedFolders() {
  const saved = new Set((await savedFolders(MOUNT)).map((entry) => entry.path));
  for (const at of [...folders.keys(), ...waiting.keys()]) if (!saved.has(at)) release(at);
  await restoreFolders();
}

const announceFolders = () => peers?.postMessage([{ op: 'folders' }]);

export function listFolders() {
  const connected = [...folders.keys()].map((path) => ({ path, connected: true }));
  const held = [...waiting].map(([path, { reason }]) => ({ path, connected: false, reason }));
  return [...connected, ...held].sort((a, b) => (a.path < b.path ? -1 : 1));
}

export const folderHandle = (path) => folders.get(path)?.handle ?? waiting.get(path)?.handle ?? null;

export async function attachFolder(path, handle) {
  await hydrate();
  await flushFs();
  const at = norm(path);
  if (holdsFolder(at) || folderOf(at)) throw busy('mount', at);
  if (occupied(at)) throw fail('EEXIST', 'mount', at, 'something is already there in the sandbox; move it or choose another name');
  if (dirs.has(at)) {
    rmSync(at, { recursive: true });
    await flushFs();
  }
  const skipped = await connect(at, handle);
  await saveFolder(MOUNT, at, handle);
  announceFolders();
  return { path: at, files: [...files.keys()].filter((file) => file.startsWith(at + '/')).length, skipped };
}

export async function detachFolder(path) {
  await hydrate();
  await flushFs();
  const at = norm(path);
  if (!folders.has(at) && !waiting.has(at)) throw fail('ENOENT', 'umount', at, 'no folder is connected here');
  release(at);
  await forgetFolder(MOUNT, at);
  await flushFs();
  announceFolders();
}

export async function syncFolders() {
  await hydrate();
  for (const [at, folder] of folders) await scanFolder(folder, at, folder.handle);
}

export const takeWriteFailures = () => writeFailures.splice(0);

export async function refreshFolderPath(path, deep = false) {
  if (!folders.size) return;
  const target = resolvePath(path);
  const under = folderOf(target);
  if (!under || dirty.has(target)) return;
  const { parts, base } = diskPlace(target);
  let dir = base;
  for (const part of parts) if (dir !== null) dir = await dir.getDirectoryHandle(part).catch(unlessMissing);
  if (dir?.kind === 'directory') {
    const fresh = !dirs.has(target);
    holdDirs(target, Date.now());
    if (fresh) changed(target);
    await scanFolder(under.folder, target, dir, deep);
    return;
  }
  if (dirs.has(target)) dropPath(target);
  const parent = await parentHandle(base, parts);
  const file = parent && await parent.getFileHandle(parts.at(-1)).then((handle) => handle.getFile()).catch(unlessMissing);
  if (!file) dropPath(target);
  else if (!files.has(target) || under.folder.stamps.get(target) !== stampOf(file)) await refreshFromDisk(target);
}

let hydration = null;

export function hydrate() {
  hydration ??= loadTree();
  return hydration;
}

const READ_ATTEMPTS = 20;

async function readStable(entry) {
  for (let attempt = 1; ; attempt += 1) {
    const file = await entry.getFile();
    try {
      return { file, bytes: Buffer.from(await file.arrayBuffer()) };
    } catch (error) {
      if (error?.name !== 'NotReadableError' || attempt === READ_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt));
    }
  }
}

async function loadTree() {
  const opfs = await globalThis.navigator.storage.getDirectory();
  root = await opfs.getDirectoryHandle(MOUNT, { create: true });
  files.clear();
  dirs.clear();
  dirs.add('/');
  links.clear();
  attrs.clear();
  meta.clear();
  dirty.clear();
  folders.clear();
  waiting.clear();
  replaced.clear();
  inos.clear();
  ctimes.clear();
  renamed.clear();
  async function walk(handle, prefix) {
    for await (const [name, entry] of handle.entries()) {
      const full = prefix + '/' + name;
      if (entry.kind === 'directory') {
        dirs.add(full);
        await walk(entry, full).catch(unlessMissing);
      } else {
        const read = await readStable(entry).catch(unlessMissing);
        if (!read) continue;
        files.set(full, read.bytes);
        meta.set(full, { mtimeMs: read.file.lastModified });
        revisions.set(full, ++revision);
      }
    }
  }
  peers ??= openPeers();
  await walk(root, '');
  deriveDirTimes(Date.now());
  loadSidecars();
  await restoreFolders();
}

function deriveDirTimes(now) {
  const newest = new Map();
  const raise = (dir, mtimeMs) => {
    if (mtimeMs > (newest.get(dir) ?? 0)) newest.set(dir, mtimeMs);
  };
  for (const [path, info] of meta) for (let dir = posix.dirname(path); ; dir = posix.dirname(dir)) {
    raise(dir, info.mtimeMs);
    if (dir === '/') break;
  }
  for (const dir of [...dirs].sort((a, b) => a.length - b.length)) {
    meta.set(dir, { mtimeMs: newest.get(dir) ?? (dir === '/' ? now : meta.get(posix.dirname(dir)).mtimeMs) });
  }
}

function loadSidecars() {
  const before = heldSidecars();
  readSidecars();
  const after = heldSidecars();
  for (const path of new Set([...before.keys(), ...after.keys()])) if (before.get(path) !== after.get(path)) changed(path);
}

function heldSidecars() {
  return new Map([...new Set([...attrs.keys(), ...links.keys()])].map((path) => [path, JSON.stringify([attrs.get(path), links.get(path)])]));
}

function readSidecars() {
  const storedAttrs = files.get(ATTR_FILE);
  if (storedAttrs) {
    attrs.clear();
    for (const [path, value] of JSON.parse(Buffer.from(storedAttrs).toString('utf8'))) {
      attrs.set(path, value);
      if (value.mtimeMs !== undefined && meta.has(path)) meta.set(path, { mtimeMs: value.mtimeMs });
    }
  }
  const stored = files.get(LINKS_FILE);
  if (stored) {
    for (const link of links.keys()) meta.delete(link);
    links.clear();
    for (const [link, target] of JSON.parse(Buffer.from(stored).toString('utf8'))) {
      links.set(link, target);
      meta.set(link, meta.get(LINKS_FILE) ?? { mtimeMs: 0 });
    }
  }
}

let peers = null;
let applying = Promise.resolve();

export const peersApplied = () => applying;

function openPeers() {
  if (!globalThis.BroadcastChannel) return null;
  const channel = new BroadcastChannel(`thebird-fs:${MOUNT}`);
  channel.unref?.();
  channel.onmessage = ({ data }) => {
    if (Array.isArray(data)) applying = applying.then(hydrate).then(() => applyPeerChanges(data)).catch(() => {});
  };
  return channel;
}

function dropTree(path) {
  for (const file of [...files.keys()]) {
    if ((file === path || file.startsWith(path + '/')) && !dirty.has(file)) {
      files.delete(file);
      meta.delete(file);
      inos.delete(file);
      revisions.set(file, ++revision);
      changed(file);
    }
  }
  for (const dir of [...dirs]) if (dir !== '/' && (dir === path || dir.startsWith(path + '/')) && !dirty.has(dir)) {
    dirs.delete(dir);
    inos.delete(dir);
    changed(dir);
  }
}

async function applyPeerChanges(changes) {
  const carried = changes.flatMap(({ path, from }) => (inos.has(from) ? [[path, inos.get(from)]] : []));
  for (const { path, op, dir, mtimeMs } of changes) {
    if (op === 'folders') await followSavedFolders();
    if (typeof path !== 'string' || dirty.has(path)) continue;
    if (op === 'delete') dropTree(path);
    else if (dir) {
      const fresh = !dirs.has(path);
      holdDirs(path, Number.isFinite(mtimeMs) ? mtimeMs : Date.now());
      if (Number.isFinite(mtimeMs)) meta.set(path, { mtimeMs });
      if (fresh) changed(path);
    } else await refreshFromDisk(path);
    if (path === LINKS_FILE || path === ATTR_FILE) loadSidecars();
  }
  for (const [path, ino] of carried) if (files.has(path) || dirs.has(path)) inos.set(path, ino);
}

export async function refreshFromDisk(path) {
  await hydrate();
  const target = resolvePath(path, false);
  if (dirty.has(target)) return;
  const { under, parts, base } = diskPlace(target);
  if (!parts.length) return;
  const dir = await parentHandle(base, parts).catch(() => null);
  const read = dir === null ? null : await dir.getFileHandle(parts.at(-1)).then(readStable).catch((error) => {
    if (error?.name === 'NotReadableError') throw error;
    return null;
  });
  if (read === null) {
    if (files.delete(target)) {
      meta.delete(target);
      inos.delete(target);
      revisions.set(target, ++revision);
      changed(target);
    }
    return;
  }
  const { file, bytes } = read;
  under?.folder.stamps.set(target, stampOf(file));
  const held = files.get(target);
  if (held && sameBytes(held, bytes)) return;
  holdDirs(posix.dirname(target), file.lastModified);
  files.set(target, bytes);
  meta.set(target, { mtimeMs: file.lastModified });
  revisions.set(target, ++revision);
  changed(target);
}

const flushListeners = new Set();

export function onFlush(listener) {
  flushListeners.add(listener);
  return () => flushListeners.delete(listener);
}

let flushing = Promise.resolve();
let unfinished = 0;

export function pendingWrites() {
  return dirty.size > 0 || unfinished > 0;
}

export function flushFs() {
  unfinished += 1;
  const turn = flushing.then(flushNow);
  flushing = turn.catch(() => {}).finally(() => (unfinished -= 1));
  return turn;
}

async function flushNow() {
  const pending = [...dirty];
  const swapped = [...replaced];
  dirty.clear();
  replaced.clear();
  const changes = pending.map(([path, op]) => ({ path, op, dir: dirs.has(path), ...(renamed.has(path) ? { from: renamed.get(path) } : {}) }));
  renamed.clear();
  const times = [...timed].filter((path) => dirs.has(path)).map((path) => ({ path, op: 'write', dir: true, mtimeMs: meta.get(path).mtimeMs }));
  timed.clear();
  for (const path of swapped) await clearOtherKind(path).catch(() => {});
  const failed = [];
  for (const [path, op] of saveOrder(pending)) await writeOne(path, op).catch((error) => failed.push([path, op, error]));
  for (const [path, op, error] of failed) {
    if (!dirty.has(path)) dirty.set(path, op);
    if (swapped.includes(path)) replaced.add(path);
    if (folderOf(path)) writeFailures.push(`${path}: ${error.message}`);
  }
  if (changes.length || times.length) peers?.postMessage([...changes, ...times]);
  for (const listener of flushListeners) listener(changes);
  const broken = failed.find(([path]) => !folderOf(path));
  if (broken) throw broken[2];
}

import { Buffer } from './buffer.js';
import { posix } from 'gm-lib';
import { workspaceMount } from './sandbox.js';

export const MOUNT = workspaceMount();
const LINKS_FILE = '/.thebird/links.json';
const ATTR_FILE = '/.thebird/attrs.json';
const MAX_LINKS = 40;
const MAX_NAME_BYTES = 255;
const STRAY_BYTES = /\p{Surrogate}/gu;
const DISK_ESCAPE = '\uf05c';
const DISK_REFUSED = /[\\\uf05c\p{Surrogate}]/gu;
const DISK_ESCAPED = /\uf05c([0-9a-f]{4})/g;
const files = new Map();
const dirs = new Set(['/']);
const links = new Map();
const attrs = new Map();
const meta = new Map();
const dirty = new Map();
const revisions = new Map();
const timed = new Set();
let revision = 0;
const fds = new Map();
let nextFd = 3;
let root = null;

function insideFile(path) {
  for (let parent = posix.dirname(resolvePath(path)); parent !== '/'; parent = posix.dirname(parent)) {
    if (files.has(parent)) return true;
    if (dirs.has(parent)) return false;
  }
  return false;
}

function fail(code, syscall, path, message) {
  if (code === 'ENOENT' && insideFile(path)) return fail('ENOTDIR', syscall, path, 'not a directory');
  const err = new Error(`${code}: ${message}, ${syscall} '${path}'`);
  err.code = code;
  err.syscall = syscall;
  err.path = path;
  return err;
}

function norm(path) {
  return posix.resolve('/', String(path));
}

const tooLong = (name) => name.length * 3 > MAX_NAME_BYTES && Buffer.byteLength(name.replace(STRAY_BYTES, '?')) > MAX_NAME_BYTES;

function resolvePath(path, followLast = true, depth = 0) {
  const parts = norm(path).split('/').filter(Boolean);
  let current = '/';
  for (let i = 0; i < parts.length; i++) {
    if (tooLong(parts[i])) throw fail('ENAMETOOLONG', 'open', norm(path), 'name too long');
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

const HAS_PARENT = /(^|\/)\.\.(\/|$)/;

export function pathFrom(base, path) {
  if (links.size === 0 || !HAS_PARENT.test(path)) return posix.resolve(base, path);
  let current = path.startsWith('/') ? '/' : posix.resolve(base);
  for (const part of path.split('/')) {
    if (part !== '..') {
      current = posix.join(current, part);
      continue;
    }
    try {
      const folder = resolvePath(current);
      if (dirs.has(folder)) current = posix.dirname(folder);
    } catch {
      return posix.join(current, posix.basename(path));
    }
  }
  return current;
}

function mark(path, op) {
  dirty.set(path, op);
  revisions.set(path, ++revision);
}

export function currentRevision() {
  return revision;
}

export function changedSince(since) {
  const changed = [];
  for (const [path, rev] of revisions) if (rev > since) changed.push(path);
  return changed;
}

export function takeChanges(paths = null) {
  const chosen = new Set(paths ?? [...files.keys(), ...dirs, LINKS_FILE, ATTR_FILE]);
  const changes = { gone: [], dirs: [], files: [], links: null, attrs: null, times: [] };
  const parents = new Set();
  for (const path of chosen) {
    if (path === LINKS_FILE) changes.links = [...links].map(([link, target]) => [link, target, meta.get(link)?.mtimeMs ?? 0]);
    else if (path === ATTR_FILE) changes.attrs = [...attrs];
    else {
      parents.add(posix.dirname(path));
      if (files.has(path)) changes.files.push([path, new Uint8Array(files.get(path)), meta.get(path)?.mtimeMs ?? 0]);
      else if (dirs.has(path)) changes.dirs.push([path, meta.get(path)?.mtimeMs ?? 0]);
      else changes.gone.push(path);
    }
  }
  for (const path of parents) if (dirs.has(path) && meta.has(path)) changes.times.push([path, meta.get(path).mtimeMs]);
  return changes;
}

export function putChanges(changes) {
  for (const path of changes.gone) {
    if (files.has(path)) detachNodes(path);
    files.delete(path);
    dirs.delete(path);
    meta.delete(path);
    timed.delete(path);
    mark(path, 'delete');
  }
  for (const [path, mtimeMs] of changes.dirs) {
    dirs.add(path);
    meta.set(path, { mtimeMs });
    mark(path, 'write');
  }
  for (const [path, bytes, mtimeMs] of changes.files) {
    files.set(path, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    meta.set(path, { mtimeMs });
    mark(path, 'write');
  }
  if (changes.links) {
    links.clear();
    for (const [link, target, mtimeMs] of changes.links) {
      links.set(link, target);
      meta.set(link, { mtimeMs });
    }
    saveLinks();
  }
  if (changes.attrs) {
    attrs.clear();
    for (const [path, attr] of changes.attrs) attrs.set(path, attr);
    saveAttrs();
  }
  for (const [path, mtimeMs] of changes.times) if (dirs.has(path)) {
    meta.set(path, { mtimeMs });
    timed.add(path);
  }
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

function created(path, full, usual = 0o644) {
  const mode = full & ~creationMask;
  if (mode === usual || path === '/.thebird' || path.startsWith('/.thebird/')) return;
  attrs.set(path, { ...attrs.get(path), mode });
  saveAttrs();
}

function addDir(path, mode = 0o777) {
  dirs.add(path);
  created(path, mode, 0o755);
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

const inodes = new Map();
let nextInode = 131073;

function inodeOf(path) {
  const id = attrs.get(path)?.hard;
  const key = id === undefined ? path : `hard:${id}`;
  if (!inodes.has(key)) inodes.set(key, nextInode++);
  return inodes.get(key);
}

function moveInodes(source, target) {
  if (source === target) return;
  const prefix = source + '/';
  for (const key of [...inodes.keys()]) {
    if (key === target || key.startsWith(target + '/')) inodes.delete(key);
  }
  for (const [key, value] of [...inodes]) {
    if (key !== source && !key.startsWith(prefix)) continue;
    inodes.delete(key);
    inodes.set(target + key.slice(source.length), value);
  }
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

const spare = new WeakMap();

function patched(previous, at, bytes) {
  const size = Math.max(previous.byteLength, at + bytes.byteLength);
  let room = previous.buffer;
  if (spare.get(room) !== previous.byteLength || size > room.byteLength) {
    room = new Uint8Array(size === previous.byteLength ? size : Math.max(size, previous.byteLength * 2)).buffer;
    new Uint8Array(room).set(previous);
  }
  const whole = Buffer.from(room, 0, size);
  if (at > previous.byteLength) whole.fill(0, previous.byteLength, at);
  whole.set(bytes, at);
  spare.set(room, size);
  return whole;
}

const openNodes = new Set();

const nodesUnder = (path) => {
  const under = (held) => held === path || held.startsWith(path + '/');
  return { under, nodes: openNodes.size === 0 ? [] : [...openNodes].filter((node) => under(node.path)) };
};

function detachNodes(path) {
  const { under, nodes } = nodesUnder(path);
  for (const node of nodes) {
    const other = hardMembers(node.path).find((member) => !under(member));
    if (other === undefined) {
      node.bytes = files.get(node.path) ?? Buffer.alloc(0);
      openNodes.delete(node);
    }
    node.path = other ?? null;
  }
}

function moveNodes(source, target) {
  for (const node of nodesUnder(source).nodes) node.path = target + node.path.slice(source.length);
}

function replaceAttrs(source, target) {
  moveInodes(source, target);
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

function statOf(path) {
  if (files.has(path)) {
    const info = meta.get(path) ?? { mtimeMs: Date.now() };
    const attr = attrs.get(path) ?? {};
    return {
      size: files.get(path).byteLength,
      mode: 0o100000 | (attr.mode ?? 0o644),
      ino: inodeOf(path),
      nlink: hardMembers(path).length,
      dev: 0,
      uid: attr.uid ?? 1000,
      gid: attr.gid ?? 1000,
      mtimeMs: info.mtimeMs,
      ctimeMs: Math.max(info.mtimeMs, attr.ctimeMs ?? 0),
      atimeMs: attr.atimeMs ?? info.mtimeMs,
      mtime: new Date(info.mtimeMs),
      ctime: new Date(Math.max(info.mtimeMs, attr.ctimeMs ?? 0)),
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
      ino: inodeOf(path),
      nlink: 1,
      dev: 0,
      uid: attr.uid ?? 1000,
      gid: attr.gid ?? 1000,
      mtimeMs,
      ctimeMs: Math.max(mtimeMs, attr.ctimeMs ?? 0),
      atimeMs: attr.atimeMs ?? mtimeMs,
      mtime: new Date(mtimeMs),
      ctime: new Date(Math.max(mtimeMs, attr.ctimeMs ?? 0)),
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
    ino: inodeOf(path),
    nlink: 1,
    dev: 0,
    uid: attr.uid ?? 1000,
    gid: attr.gid ?? 1000,
    mtimeMs: info.mtimeMs,
    ctimeMs: info.mtimeMs,
    atimeMs: attr.atimeMs ?? info.mtimeMs,
    mtime: new Date(info.mtimeMs),
    ctime: new Date(info.mtimeMs),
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
  let target;
  try {
    target = resolvePath(path);
  } catch {
    return false;
  }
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
  if (flag.startsWith('a') && files.has(target) && !flag.includes('x')) return appendFileSync(path, data, options);
  if (flag.includes('x') && files.has(target)) throw fail('EEXIST', 'open', target, 'file already exists');
  ensureParent(target, 'open');
  const fresh = !files.has(target);
  if (fresh) touchParent(target);
  storeBytes(target, bytesFrom(data, encoding));
  if (fresh) created(target, (typeof options === 'object' ? options?.mode : undefined) ?? 0o666);
  touch(target);
  mark(target, 'write');
}

export function appendFileSync(path, data, options) {
  const target = resolvePath(path);
  const encoding = typeof options === 'string' ? options : options?.encoding;
  if (dirs.has(target)) throw fail('EISDIR', 'open', target, 'illegal operation on a directory');
  ensureParent(target, 'open');
  const previous = files.get(target) ?? Buffer.alloc(0);
  const fresh = !files.has(target);
  if (fresh) touchParent(target);
  storeBytes(target, patched(previous, previous.byteLength, bytesFrom(data, encoding)));
  if (fresh) created(target, (typeof options === 'object' ? options?.mode : undefined) ?? 0o666);
  touch(target);
  mark(target, 'write');
}

export function mkdirSync(path, options) {
  const target = options?.recursive ? resolvePath(path) : resolvePath(path, false);
  const mode = typeof options === 'number' ? options : options?.mode;
  if (options?.recursive) {
    let first;
    const parts = target.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current += '/' + part;
      if (files.has(current)) throw current === target ? fail('EEXIST', 'mkdir', target, 'file already exists') : fail('ENOTDIR', 'mkdir', target, 'not a directory');
      if (!dirs.has(current)) {
        addDir(current, mode);
        first ??= current;
      }
    }
    return first;
  }
  if (dirs.has(target) || files.has(target) || links.has(target)) throw fail('EEXIST', 'mkdir', target, 'file already exists');
  ensureParent(target, 'mkdir');
  addDir(target, mode);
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
    next.ctimeMs = Date.now();
    if (attr === 'mtime') {
      next.mtimeMs = value;
      meta.set(member, { mtimeMs: value });
      if (dirs.has(member)) timed.add(member);
    }
    attrs.set(member, next);
  }
  saveAttrs();
  return 0;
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
    touchParent(node);
    saveLinks();
    return;
  }
  const target = node;
  if (!existsSync(target)) {
    if (options?.force) return;
    throw fail('ENOENT', 'rm', target, 'no such file or directory');
  }
  if (files.has(target)) {
    detachNodes(target);
    files.delete(target);
    meta.delete(target);
    mark(target, 'delete');
    forgetAttrs(target);
    touchParent(target);
    return;
  }
  const hasChildren = childrenOf(target).length > 0;
  if (hasChildren && !options?.recursive) throw fail('ENOTEMPTY', 'rm', target, 'directory not empty');
  detachNodes(target);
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
  touchParent(target);
}

export function unlinkSync(path) {
  const target = resolvePath(path, false);
  if (links.has(target)) {
    links.delete(target);
    meta.delete(target);
    forgetAttrs(target);
    touchParent(target);
    saveLinks();
    return;
  }
  if (dirs.has(target)) throw fail('EISDIR', 'unlink', target, 'illegal operation on a directory');
  if (!files.has(target)) throw fail('ENOENT', 'unlink', target, 'no such file or directory');
  detachNodes(target);
  files.delete(target);
  meta.delete(target);
  forgetAttrs(target);
  touchParent(target);
  mark(target, 'delete');
}

function clearTarget(source, target) {
  const folder = !links.has(source) && dirs.has(source);
  if (folder && target.startsWith(source + '/')) throw fail('EINVAL', 'rename', source, 'invalid argument');
  if (links.has(target) || files.has(target)) {
    if (folder) throw fail('ENOTDIR', 'rename', source, 'not a directory');
    if (!links.delete(target)) {
      detachNodes(target);
      files.delete(target);
      mark(target, 'delete');
    }
  } else if (dirs.has(target)) {
    if (!folder) throw fail('EISDIR', 'rename', source, 'illegal operation on a directory');
    if (childrenOf(target).length > 0) throw fail('ENOTEMPTY', 'rename', source, 'directory not empty');
    dirs.delete(target);
  }
  meta.delete(target);
}

export function renameSync(from, to) {
  const source = resolvePath(from, false);
  const target = resolvePath(to, false);
  if (!links.has(source) && !existsSync(source)) throw fail('ENOENT', 'rename', source, 'no such file or directory');
  ensureParent(target, 'rename');
  if (source === target) return;
  clearTarget(source, target);
  moveNodes(source, target);
  if (links.has(source)) {
    replaceAttrs(source, target);
    const value = links.get(source);
    links.delete(source);
    meta.set(target, meta.get(source) ?? { mtimeMs: Date.now() });
    meta.delete(source);
    links.set(target, value);
    touchParent(source);
    touchParent(target);
    saveLinks();
    return;
  }
  replaceAttrs(source, target);
  touchParent(source);
  touchParent(target);
  if (files.has(source)) {
    const kept = meta.get(source) ?? { mtimeMs: Date.now() };
    files.set(target, files.get(source));
    files.delete(source);
    meta.delete(source);
    meta.set(target, kept);
    mark(source, 'delete');
    mark(target, 'write');
    return;
  }
  const prefix = source + '/';
  const moved = [...files.keys()].filter((file) => file.startsWith(prefix));
  for (const file of moved) {
    const next = target + file.slice(source.length);
    const kept = meta.get(file) ?? { mtimeMs: Date.now() };
    files.set(next, files.get(file));
    files.delete(file);
    meta.delete(file);
    meta.set(next, kept);
  }
  for (const dir of [...dirs]) if (dir === source || dir.startsWith(prefix)) {
    const renamed = target + dir.slice(source.length);
    dirs.delete(dir);
    dirs.add(renamed);
    meta.set(renamed, meta.get(dir) ?? { mtimeMs: Date.now() });
    meta.delete(dir);
    timed.delete(dir);
    timed.add(renamed);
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
  markTree(source, 'delete');
  for (const file of files.keys()) if (file === target || file.startsWith(target + '/')) mark(file, 'write');
  for (const dir of dirs) if (dir === target || dir.startsWith(target + '/')) mark(dir, 'write');
}

export function openFile(path, { read = false, write = false, append = false, create = false, exclusive = false, truncate = false, mode = 0o666 } = {}) {
  const target = resolvePath(path);
  if (create && exclusive && (files.has(target) || dirs.has(target) || links.has(resolvePath(path, false)))) throw fail('EEXIST', 'open', target, 'file already exists');
  if (dirs.has(target)) {
    if (write || create) throw fail('EISDIR', 'open', target, 'illegal operation on a directory');
  } else if (!files.has(target)) {
    if (!create) throw fail('ENOENT', 'open', target, 'no such file or directory');
    ensureParent(target, 'open');
    touchParent(target);
    storeBytes(target, Buffer.alloc(0));
    created(target, mode);
    touch(target);
    mark(target, 'write');
  } else if (truncate) {
    storeBytes(target, Buffer.alloc(0));
    touch(target);
    mark(target, 'write');
  }
  const node = [...openNodes].find((held) => held.path === target) ?? { path: target, bytes: null, count: 0 };
  openNodes.add(node);
  node.count += 1;
  const fd = nextFd++;
  fds.set(fd, { node, read, write, append, position: 0 });
  return fd;
}

export function openBytes(bytes) {
  const fd = nextFd++;
  fds.set(fd, { node: { path: null, bytes: Buffer.from(bytes), count: 1 }, read: true, write: false, append: false, position: 0 });
  return fd;
}

export function openSync(path, flags = 'r') {
  const kind = flags[0];
  const both = flags.includes('+');
  return openFile(path, { read: kind === 'r' || both, write: kind !== 'r' || both, append: kind === 'a', create: kind !== 'r', exclusive: flags.includes('x'), truncate: kind === 'w' });
}

function handleOf(fd, syscall, mode) {
  const handle = fds.get(fd);
  if (!handle || (mode && !handle[mode])) throw fail('EBADF', syscall, String(fd), 'bad file descriptor');
  return handle;
}

const heldBytes = ({ path, bytes }) => (path === null ? bytes : files.get(path) ?? Buffer.alloc(0));

function holdBytes(node, bytes) {
  if (node.path === null) {
    node.bytes = bytes;
    return;
  }
  storeBytes(node.path, bytes);
  touch(node.path);
  mark(node.path, 'write');
}

export function readSync(fd, buffer, offset = 0, length = buffer.byteLength - offset, position = null) {
  const handle = handleOf(fd, 'read', 'read');
  if (handle.node.path !== null && dirs.has(handle.node.path)) throw fail('EISDIR', 'read', handle.node.path, 'illegal operation on a directory');
  const source = heldBytes(handle.node);
  const start = position ?? handle.position;
  const count = Math.max(0, Math.min(length, source.byteLength - start));
  buffer.set(source.subarray(start, start + count), offset);
  if (position === null) handle.position += count;
  return count;
}

function writeBytes(handle, bytes, position) {
  const previous = heldBytes(handle.node);
  const at = handle.append ? previous.byteLength : position ?? handle.position;
  if (bytes.byteLength > 0) holdBytes(handle.node, patched(previous, at, bytes));
  if (position === null) handle.position = at + bytes.byteLength;
  return bytes.byteLength;
}

export function writeSync(fd, data, ...rest) {
  return writeBytes(handleOf(fd, 'write', 'write'), bytesFrom(data, typeof rest[0] === 'string' ? rest[0] : undefined), null);
}

export function writeAtSync(fd, data, position) {
  return writeBytes(handleOf(fd, 'write', 'write'), bytesFrom(data), position);
}

export function truncateSync(fd, size) {
  const { node, write } = handleOf(fd, 'ftruncate');
  if (!write) throw fail('EINVAL', 'ftruncate', String(fd), 'invalid argument');
  const next = Buffer.alloc(size);
  next.set(heldBytes(node).subarray(0, size));
  holdBytes(node, next);
}

export function pathOfFd(fd, syscall) {
  return handleOf(fd, syscall).node.path;
}

export function fstatSync(fd) {
  const { node } = handleOf(fd, 'fstat');
  if (node.path !== null) return statOf(node.path);
  const now = Date.now();
  const info = { size: node.bytes.byteLength, mode: 0o100644, ino: 0, nlink: 0, dev: 0, uid: 1000, gid: 1000, mtimeMs: now, ctimeMs: now, atimeMs: now, mtime: new Date(now), ctime: new Date(now), atime: new Date(now) };
  return { ...info, isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false };
}

export function rmdirSync(path) {
  const target = resolvePath(path, false);
  if (links.has(target) || files.has(target)) throw fail('ENOTDIR', 'rmdir', target, 'not a directory');
  if (!dirs.has(target)) throw fail('ENOENT', 'rmdir', target, 'no such file or directory');
  rmSync(target);
}

export function duplicate(fd) {
  const handle = handleOf(fd, 'dup');
  const copy = nextFd++;
  fds.set(copy, handle);
  handle.node.count += 1;
  return copy;
}

export function closeSync(fd) {
  const handle = handleOf(fd, 'close');
  fds.delete(fd);
  handle.node.count -= 1;
  if (handle.node.count === 0) openNodes.delete(handle.node);
}

const NAME_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export const randomName = (length) => Array.from({ length }, () => NAME_CHARS[Math.floor(Math.random() * NAME_CHARS.length)]).join('');

export function mkdtempSync(prefix) {
  const target = norm(prefix) + (/\/$/.test(prefix) ? '/' : '') + randomName(6);
  mkdirSync(target, { recursive: true, mode: 0o700 });
  return target;
}

export function watch() {
  return { close() {}, on() { return this; }, once() { return this; } };
}

const diskName = (name) => name.replace(DISK_REFUSED, (char) => DISK_ESCAPE + char.charCodeAt(0).toString(16).padStart(4, '0'));
const nameFromDisk = (name) => name.replace(DISK_ESCAPED, (_, code) => String.fromCharCode(Number.parseInt(code, 16)));

const absent = (error) => {
  if (error.name !== 'NotFoundError' && error.name !== 'TypeMismatchError') throw error;
  return null;
};

async function diskFolder(parts) {
  let dir = root;
  for (const part of parts) if (dir !== null) dir = await dir.getDirectoryHandle(diskName(part)).catch(absent);
  return dir;
}

async function diskEntry(dir, name, kind) {
  const stored = diskName(name);
  const open = () => (kind === 'dir' ? dir.getDirectoryHandle(stored, { create: true }) : dir.getFileHandle(stored, { create: true }));
  try {
    return await open();
  } catch (error) {
    if (error.name !== 'TypeMismatchError') throw error;
    await dir.removeEntry(stored, { recursive: true });
    return open();
  }
}

async function writeOne(path, op) {
  const parts = path.split('/').filter(Boolean);
  if (op === 'delete') {
    const dir = await diskFolder(parts.slice(0, -1));
    if (dir) await dir.removeEntry(diskName(parts.at(-1)), { recursive: true }).catch(absent);
    return;
  }
  const folder = dirs.has(path);
  if (!folder && !files.has(path)) return;
  let dir = root;
  for (const part of folder ? parts : parts.slice(0, -1)) dir = await diskEntry(dir, part, 'dir');
  if (folder) return;
  const handle = await diskEntry(dir, parts.at(-1), 'file');
  const writable = await handle.createWritable();
  await writable.write(files.get(path));
  await writable.close();
}

let hydration = null;

export function hydrate() {
  hydration ??= loadTree();
  return hydration;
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
  async function walk(handle, prefix) {
    for await (const [name, entry] of handle.entries()) {
      const full = prefix + '/' + nameFromDisk(name);
      if (entry.kind === 'directory') {
        dirs.add(full);
        await walk(entry, full);
      } else {
        const file = await entry.getFile();
        files.set(full, Buffer.from(await file.arrayBuffer()));
        meta.set(full, { mtimeMs: file.lastModified });
        revisions.set(full, ++revision);
      }
    }
  }
  await walk(root, '');
  deriveDirTimes(Date.now());
  loadSidecars();
  peers ??= openPeers();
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

function openPeers() {
  if (!globalThis.BroadcastChannel) return null;
  const channel = new BroadcastChannel(`thebird-fs:${MOUNT}`);
  channel.unref?.();
  channel.onmessage = ({ data }) => {
    if (Array.isArray(data)) applying = applying.then(() => applyPeerChanges(data)).catch(() => {});
  };
  return channel;
}

function dropTree(path) {
  for (const file of [...files.keys()]) {
    if ((file === path || file.startsWith(path + '/')) && !dirty.has(file)) {
      files.delete(file);
      meta.delete(file);
      revisions.set(file, ++revision);
    }
  }
  for (const dir of [...dirs]) if (dir !== '/' && (dir === path || dir.startsWith(path + '/')) && !dirty.has(dir)) dirs.delete(dir);
}

async function applyPeerChanges(changes) {
  for (const { path, op, dir, mtimeMs } of changes) {
    if (typeof path !== 'string' || dirty.has(path)) continue;
    if (op === 'delete') dropTree(path);
    else if (dir) {
      holdDirs(path, Number.isFinite(mtimeMs) ? mtimeMs : Date.now());
      if (Number.isFinite(mtimeMs)) meta.set(path, { mtimeMs });
    } else await refreshFromDisk(path);
    if (path === LINKS_FILE || path === ATTR_FILE) loadSidecars();
  }
}

export async function refreshFromDisk(path) {
  await hydrate();
  const target = resolvePath(path, false);
  if (dirty.has(target)) return;
  const parts = target.split('/').filter(Boolean);
  const dir = await diskFolder(parts.slice(0, -1));
  const file = dir === null ? null : await dir.getFileHandle(diskName(parts.at(-1))).then((handle) => handle.getFile()).catch(() => null);
  if (file === null) {
    if (files.delete(target)) {
      meta.delete(target);
      revisions.set(target, ++revision);
    }
    return;
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const held = files.get(target);
  if (held && held.byteLength === bytes.byteLength && held.every((byte, at) => byte === bytes[at])) return;
  holdDirs(posix.dirname(target), file.lastModified);
  files.set(target, bytes);
  meta.set(target, { mtimeMs: file.lastModified });
  revisions.set(target, ++revision);
}

const flushListeners = new Set();

export function onFlush(listener) {
  flushListeners.add(listener);
  return () => flushListeners.delete(listener);
}

async function flushPending() {
  const marked = [...dirty];
  const pending = [...marked.filter(([, op]) => op === 'delete'), ...marked.filter(([, op]) => op !== 'delete')];
  dirty.clear();
  const times = [...timed].filter((path) => dirs.has(path)).map((path) => ({ path, op: 'write', dir: true, mtimeMs: meta.get(path).mtimeMs }));
  timed.clear();
  const changes = [];
  const failures = [];
  for (const [path, op] of pending) {
    const change = { path, op, dir: dirs.has(path) };
    try {
      await writeOne(path, op);
      changes.push(change);
    } catch (error) {
      failures.push({ path, reason: error?.message ?? String(error) });
      if (!dirty.has(path)) dirty.set(path, op);
    }
  }
  if (changes.length || times.length) peers?.postMessage([...changes, ...times]);
  for (const listener of flushListeners) listener(changes);
  if (failures.length === 0) return;
  const [{ path, reason }] = failures;
  const what = failures.length === 1 ? `${path} is` : `${failures.length} files are`;
  throw new Error(`${what} not saved in the browser's storage yet and would be lost by a reload (${failures.length === 1 ? '' : `${path}: `}${reason}); the next command tries again`);
}

let flushing = Promise.resolve();

export function flushFs() {
  const turn = flushing.then(flushPending);
  flushing = turn.catch(() => {});
  return turn;
}

import { Dict, FileExistsError, NotImplementedError, OSError, TypeError, ValueError, takeKw, tup } from './core.js';
import { fs, normalize } from './vfs.js';
import * as S from './str.js';
import { platform } from './sys.js';

export const environ = new Dict([['HOME', '/home/user']]);
export const sep = '/';
export const O_RDONLY = 0;
export const O_WRONLY = 1;
export const O_RDWR = 2;
export const O_CREAT = 64;
export const O_EXCL = 128;
export const O_TRUNC = 512;
export const O_APPEND = 1024;
export const SEEK_SET = 0;
export const SEEK_CUR = 1;
export const SEEK_END = 2;

export const getenv = (name, fallback = null) => environ.get(name, fallback);
export const cpu_count = () => globalThis.navigator?.hardwareConcurrency ?? 1;
export const openpty = () => {
  throw new NotImplementedError('os.openpty is not available on this platform');
};
export const mkfifo = () => {
  throw new NotImplementedError('os.mkfifo is not available on this platform');
};
export const getpid = () => 1;
let mask = 0o022;
export const umask = (next) => {
  if (globalThis.process?.umask) return globalThis.process.umask(next);
  const old = mask;
  mask = next;
  return old;
};
export const getuid = () => fs.getuid?.() ?? 1000;
export const geteuid = getuid;
export const urandom = (n) => crypto.getRandomValues(new Uint8Array(n));

export const fspath = (p) => {
  if (typeof p === 'string') return p;
  if (p && typeof p.__fspath__ === 'function') return p.__fspath__();
  throw new TypeError('expected str, bytes or os.PathLike object');
};
const absolute = (p) => {
  const s = fspath(p);
  return s.startsWith('/') ? s : `${getcwd().replace(/\/$/, '')}/${s}`;
};
export const getcwd = () => environ.get('PWD', '/home/user');
export const resolved = (p) => normalize(absolute(p));
const real = (p) => {
  const full = normalize(absolute(p));
  if (!fs.realpath) return full;
  const tail = [];
  for (let head = full; head !== '/'; head = head.slice(0, head.lastIndexOf('/')) || '/') {
    const found = fs.realpath(head);
    if (found !== null) return [found === '/' ? '' : found, ...tail].join('/') || '/';
    tail.unshift(head.slice(head.lastIndexOf('/') + 1));
  }
  return full;
};
export const symlink = (target, link) => {
  if (!fs.symlink) throw new OSError(1, 'Operation not permitted', fspath(link));
  fs.symlink(fspath(target), resolved(link));
};

export const stat_result = (info) => ({
  st_mode: (info.symlink ? 0o120000 : info.dir ? 0o040000 : info.socket ? 0o140000 : info.file === false ? 0o020000 : 0o100000) | info.mode,
  st_size: info.size,
  st_mtime: info.mtime,
  st_ctime: info.mtime,
  st_mtime_ns: Math.round(info.mtime * 1e9),
  st_uid: info.uid ?? 1000,
  st_gid: info.gid ?? 1000,
  st_nlink: info.nlink ?? 1,
  st_ino: info.ino ?? 1,
  st_dev: info.dev ?? 1,
});
export const stat = (p) => {
  const info = fs.stat(resolved(p));
  if (!info) fs.read(resolved(p));
  return stat_result(info);
};
export const lstat = (p) => {
  const full = resolved(p);
  const info = fs.lstat ? fs.lstat(full) : fs.stat(full);
  if (!info) fs.read(full);
  return stat_result(info);
};
export const chmod = (p, mode) => fs.chmod(resolved(p), mode);
export const unlink = (p) => fs.unlink(resolved(p));
export const remove = unlink;
export const rmdir = (p) => fs.rmdir(resolved(p));
export const rename = (a, b) => fs.rename(resolved(a), resolved(b));
export const replace = rename;
export const listdir = (p = '.') => fs.list(resolved(p));
export const mkdir = (p, mode = 0o777) => fs.mkdir(resolved(p), mode);
export const makedirs = (p, ...args) => {
  const named = takeKw(args) ?? {};
  const mode = args[0] ?? named.mode ?? 0o777;
  const exist = named.exist_ok ?? args[1] ?? false;
  const full = resolved(p);
  const info = fs.stat(full);
  if (info) {
    if (!exist || !info.dir) throw new FileExistsError(17, 'File exists', full);
    return;
  }
  let at = '';
  for (const part of full.split('/').filter(Boolean)) {
    at += `/${part}`;
    if (!fs.stat(at)) fs.mkdir(at, at === full ? mode : 0o777);
  }
};

const descriptors = new Map();
let nextDescriptor = 3;
const handle = (fd) => {
  const found = descriptors.get(fd);
  if (!found) throw new OSError(9, 'Bad file descriptor');
  return found;
};
export const open = (p, flags, mode = 0o777) => {
  const full = resolved(p);
  const info = fs.stat(full);
  if (info && flags & O_CREAT && flags & O_EXCL) throw new FileExistsError(17, 'File exists', full);
  if (!info) {
    if (!(flags & O_CREAT)) fs.read(full);
    fs.write(full, new Uint8Array(0), mode & 0o777);
  } else if (flags & O_TRUNC) fs.write(full, new Uint8Array(0));
  const fd = nextDescriptor++;
  descriptors.set(fd, { path: full, position: 0, append: Boolean(flags & O_APPEND) });
  return fd;
};
export const descriptor = handle;
export const close = (fd) => {
  handle(fd).release?.();
  descriptors.delete(fd);
};
export const write = (fd, data) => {
  const file = handle(fd);
  const old = fs.read(file.path);
  const at = file.append ? old.length : file.position;
  const out = new Uint8Array(Math.max(old.length, at + data.length));
  out.set(old);
  out.set(data, at);
  fs.write(file.path, out);
  file.position = at + data.length;
  return data.length;
};
export const read = (fd, n) => {
  const file = handle(fd);
  const out = fs.read(file.path).slice(file.position, file.position + n);
  file.position += out.length;
  return out;
};
export const lseek = (fd, position, whence) => {
  const file = handle(fd);
  const size = fs.read(file.path).length;
  file.position = position + (whence === SEEK_CUR ? file.position : whence === SEEK_END ? size : 0);
  return file.position;
};
export const ftruncate = (fd, length) => {
  const file = handle(fd);
  fs.write(file.path, fs.read(file.path).slice(0, length));
};
export const fsync = () => {};
export const fchmod = (fd, mode) => fs.chmod(handle(fd).path, mode);
export const fstat = (fd) => stat(handle(fd).path);
export const fdopen = (fd, mode = 'r', ...args) => {
  const file = handle(fd);
  const out = openFile(file.path, mode, ...args);
  if (mode.includes('a')) out.position = out.data.length;
  else out.position = file.position;
  const inner = out.close.bind(out);
  out.close = () => {
    inner();
    descriptors.delete(fd);
  };
  out.fileno = () => fd;
  return out;
};

const encoder = new TextEncoder();
const isSig = (encoding) => /^utf[-_]?8[-_]sig$/i.test(encoding);
export const textDecode = (bytes, encoding, errors, newline, atStart = true) => {
  const out = S.decode(bytes, isSig(encoding ?? 'utf-8') && !atStart ? 'utf-8' : (encoding ?? 'utf-8'), errors ?? 'strict');
  return newline === null || newline === undefined ? out.replace(/\r\n?/g, '\n') : out;
};
export const textEncode = (text, encoding, errors, newline, atStart = true) => {
  const out = newline === '\r' || newline === '\r\n' ? String(text).replaceAll('\n', newline) : text;
  return S.encode(out, isSig(encoding ?? 'utf-8') && !atStart ? 'utf-8' : (encoding ?? 'utf-8'), errors ?? 'strict');
};

class FileObject {
  constructor(path, mode, options, args = []) {
    this.name = path;
    this.mode = mode;
    this.binary = mode.includes('b');
    this.writable = /[wax+]/.test(mode);
    this.encoding = args[1] ?? options.encoding ?? null;
    this.errors = args[2] ?? options.errors ?? 'strict';
    this.newline = args[3] ?? options.newline ?? null;
    this.closed = false;
    const info = fs.stat(path);
    if (mode.includes('x') && info) throw new FileExistsError(17, 'File exists', path);
    if (mode.includes('w') || mode.includes('x')) fs.write(path, new Uint8Array(0));
    else if (mode.includes('a') && !info) fs.write(path, new Uint8Array(0));
    this.data = fs.read(path);
    this.position = mode.includes('a') ? this.data.length : 0;
  }
  decode(bytes, at) {
    return textDecode(bytes, this.encoding, this.errors, this.newline, at === 0);
  }
  read(n = -1) {
    const at = this.position;
    const out = this.data.slice(at, n === null || n < 0 ? this.data.length : at + n);
    this.position += out.length;
    return this.binary ? out : this.decode(out, at);
  }
  readline(limit = -1) {
    let end = this.data.indexOf(10, this.position);
    end = end < 0 ? this.data.length : end + 1;
    if (!this.binary && this.newline === null) {
      const cr = this.data.indexOf(13, this.position);
      if (cr >= 0 && cr < end - 1) end = this.data[cr + 1] === 10 ? cr + 2 : cr + 1;
    }
    if (limit >= 0) end = Math.min(end, this.position + limit);
    const at = this.position;
    const out = this.data.slice(at, end);
    this.position = end;
    return this.binary ? out : this.decode(out, at);
  }
  readlines() {
    return [...this];
  }
  *[Symbol.iterator]() {
    while (this.position < this.data.length) yield this.readline();
  }
  write(chunk) {
    if (!this.writable) throw new OSError('not writable');
    const at = this.mode.includes('a') ? this.data.length : this.position;
    const bytes = this.binary ? chunk : textEncode(chunk, this.encoding, this.errors, this.newline, at === 0);
    const out = new Uint8Array(Math.max(this.data.length, at + bytes.length));
    out.set(this.data);
    out.set(bytes, at);
    this.data = out;
    this.position = at + bytes.length;
    fs.write(this.name, this.data);
    return chunk.length;
  }
  seek(position, whence = 0) {
    this.position = position + (whence === 1 ? this.position : whence === 2 ? this.data.length : 0);
    return this.position;
  }
  tell() {
    return this.position;
  }
  truncate(size = this.position) {
    this.data = this.data.slice(0, size);
    fs.write(this.name, this.data);
    return size;
  }
  flush() {}
  fileno() {
    const fd = nextDescriptor++;
    descriptors.set(fd, { path: this.name, position: this.position, append: this.mode.includes('a') });
    return fd;
  }
  close() {
    this.closed = true;
  }
  __enter__() {
    return this;
  }
  __exit__() {
    this.close();
  }
}
export const openFile = (p, ...args) => {
  const named = takeKw(args) ?? {};
  const mode = args[0] ?? named.mode ?? 'r';
  if (typeof p === 'number') return fdopen(p, mode);
  if (!/^[rwax+bt]+$/.test(mode)) throw new ValueError(`invalid mode: ${mode}`);
  return new FileObject(resolved(p), mode, named, args.slice(1));
};

const isabs = (p) => fspath(p).startsWith('/');
const normpath = (p) => {
  const s = fspath(p);
  const parts = [];
  for (const part of s.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..' && parts.length && parts[parts.length - 1] !== '..') parts.pop();
    else if (part !== '..' || !s.startsWith('/')) parts.push(part);
  }
  const out = parts.join('/');
  return s.startsWith('/') ? `/${out}` : out || '.';
};
export const path = {
  sep: '/',
  isabs,
  normpath,
  normcase: (p) => fspath(p),
  join: (first, ...rest) => {
    let out = fspath(first);
    for (const part of rest.map(fspath)) {
      if (part.startsWith('/')) out = part;
      else out += out && !out.endsWith('/') ? `/${part}` : part;
    }
    return out;
  },
  basename: (p) => fspath(p).slice(fspath(p).lastIndexOf('/') + 1),
  dirname: (p) => {
    const s = fspath(p);
    const head = s.slice(0, s.lastIndexOf('/') + 1);
    return head && head !== '/'.repeat(head.length) ? head.replace(/\/+$/, '') : head;
  },
  split: (p) => tup(path.dirname(p), path.basename(p)),
  splitext: (p) => {
    const s = fspath(p);
    const base = path.basename(s);
    const dot = base.lastIndexOf('.');
    if (dot <= 0 || /^\.+$/.test(base.slice(0, dot))) return tup(s, '');
    const cut = s.length - (base.length - dot);
    return tup(s.slice(0, cut), s.slice(cut));
  },
  abspath: (p) => normpath(absolute(p)),
  realpath: (p) => real(p),
  expanduser: (p) => {
    const s = fspath(p);
    if (s !== '~' && !s.startsWith('~/')) return s;
    return (environ.get('HOME', '/home/user').replace(/\/+$/, '') || '') + s.slice(1) || '/';
  },
  expandvars: (p) => fspath(p).replace(/\$(\w+|\{[^}]*\})/g, (whole, name) => environ.get(name.replace(/^\{|\}$/g, ''), whole)),
  exists: (p) => Boolean(fs.stat(resolved(p))),
  lexists: (p) => Boolean(fs.lstat ? fs.lstat(resolved(p)) : fs.stat(resolved(p))),
  isfile: (p) => {
    const info = fs.stat(resolved(p));
    return info?.dir === false && info.file !== false;
  },
  isdir: (p) => fs.stat(resolved(p))?.dir === true,
  islink: (p) => Boolean((fs.lstat ? fs.lstat(resolved(p)) : fs.stat(resolved(p)))?.symlink),
  getsize: (p) => stat(p).st_size,
  getmtime: (p) => stat(p).st_mtime,
};
export const name = platform === 'win32' ? 'nt' : 'posix';

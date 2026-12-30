import * as fs from '../shims/fs.js';
import { Buffer } from '../shims/buffer.js';

const ERRNO = { EPERM: 1, ENOENT: 2, EBADF: 9, EACCES: 13, EEXIST: 17, ENOTDIR: 20, EISDIR: 21, EINVAL: 22, ENOTEMPTY: 39, ELOOP: 40 };
const O_WRONLY = 0o1;
const O_RDWR = 0o2;
const O_CREAT = 0o100;
const O_EXCL = 0o200;
const O_TRUNC = 0o1000;
const O_APPEND = 0o2000;
const S_IFMT = 0o170000;
const S_IFDIR = 0o40000;
const S_IFREG = 0o100000;
const S_IFLNK = 0o120000;
const BLOCK = 4096;
const CHANGING = new Set(['writefile', 'writeall', 'mkdir', 'mkdtemp', 'rm', 'rmdir', 'unlink', 'rename', 'copy', 'cp', 'link', 'symlink', 'chmod', 'fchmod', 'chown', 'fchown', 'utimes', 'futimes', 'truncate', 'ftruncate', 'fsync', 'close']);
const READING = new Set(['stat', 'lstat', 'access', 'readdir', 'readfile', 'open']);
const NOTHING = new Uint8Array();

const refuse = (code, message, path = '') => Object.assign(new Error(`${code}: ${message} '${path}'`), { code });

const inodeOf = (path) => {
  let hash = 2166136261;
  for (const char of path) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return hash >>> 0;
};

const described = (info, path) => [0, inodeOf(path), info.mode, info.nlink ?? 1, info.uid ?? 1000, info.gid ?? 1000, 0, info.size, BLOCK, Math.ceil(info.size / 512), info.atimeMs ?? info.mtimeMs, info.mtimeMs, info.ctimeMs ?? info.mtimeMs];

const found = (path, look = fs.lstatSync) => {
  try {
    return look(path);
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
};

export const createFiles = ({ flush = fs.flushFs } = {}) => {
  const open = new Map();

  const openAt = (path, flags, mode) => {
    const exists = found(path, fs.statSync) !== undefined;
    if (exists && flags & O_CREAT && flags & O_EXCL) throw refuse('EEXIST', 'file already exists,', path);
    if (!exists && !(flags & O_CREAT)) throw refuse('ENOENT', 'no such file or directory,', path);
    const writes = flags & (O_WRONLY | O_RDWR);
    const fd = fs.openSync(path, flags & O_TRUNC ? 'w' : flags & O_APPEND ? 'a' : writes || !exists ? 'a+' : 'r');
    if (!exists && mode !== undefined) fs.setAttrSync(path, true, 'mode', mode);
    open.set(fd, { path, position: 0, append: Boolean(flags & O_APPEND) });
    return fd;
  };

  const held = (fd) => {
    const handle = open.get(fd);
    if (!handle) throw refuse('EBADF', 'bad file descriptor', String(fd));
    return handle;
  };

  const close = (fd) => {
    held(fd);
    fs.closeSync(fd);
    open.delete(fd);
  };

  const pread = (fd, length, position) => {
    const handle = held(fd);
    const bytes = Buffer.alloc(length);
    const read = fs.readSync(fd, bytes, 0, length, position ?? handle.position);
    if (position === null || position === undefined) handle.position += read;
    return bytes.subarray(0, read);
  };

  const pwrite = (fd, body, position) => {
    const handle = held(fd);
    const own = position === null || position === undefined;
    const at = own ? (handle.append ? fs.statSync(handle.path).size : handle.position) : position;
    fs.writeAtSync(fd, body, at);
    if (own) handle.position = at + body.length;
    return body.length;
  };

  const drain = (fd) => {
    const handle = held(fd);
    return pread(fd, Math.max(0, fs.statSync(handle.path).size - handle.position), null);
  };

  const walk = (root, recursive) => {
    const list = [];
    const pending = [''];
    while (pending.length) {
      const base = pending.pop();
      const dir = base ? `${root}/${base}` : root;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const name = base ? `${base}/${entry.name}` : entry.name;
        const kind = entry.isDirectory() ? S_IFDIR : entry.isSymbolicLink() ? S_IFLNK : S_IFREG;
        list.push([name, kind]);
        if (recursive && kind === S_IFDIR) pending.push(name);
      }
    }
    return list;
  };

  const mkdir = ({ path, recursive, mode }) => {
    if (!recursive) {
      if (found(path)) throw refuse('EEXIST', 'file already exists, mkdir', path);
      fs.mkdirSync(path);
      fs.setAttrSync(path, true, 'mode', mode);
      return undefined;
    }
    let first;
    for (let probe = path; probe && probe !== '/' && !found(probe); probe = probe.slice(0, probe.lastIndexOf('/'))) first = probe;
    fs.mkdirSync(path, { recursive: true });
    return first;
  };

  const tree = (path, to, { recursive, force, errorOnExist }) => {
    const info = fs.lstatSync(path);
    if ((info.mode & S_IFMT) === S_IFDIR) {
      if (!recursive) throw refuse('EISDIR', 'is a directory, cp', path);
      fs.mkdirSync(to, { recursive: true });
      for (const name of fs.readdirSync(path)) tree(`${path}/${name}`, `${to}/${name}`, { recursive, force, errorOnExist });
      return;
    }
    if (found(to)) {
      if (!force && errorOnExist) throw refuse('EEXIST', 'file already exists, cp', to);
      if (!force) return;
      fs.unlinkSync(to);
    }
    if ((info.mode & S_IFMT) === S_IFLNK) fs.symlinkSync(fs.readlinkSync(path), to);
    else fs.writeFileSync(to, fs.readFileSync(path));
  };

  const writefile = ({ path, flags, mode }, body) => {
    const fd = openAt(path, flags, mode);
    try {
      pwrite(fd, body, null);
    } finally {
      close(fd);
    }
  };

  const readfile = ({ path }) => fs.readFileSync(path);

  const times = (path, follow, atime, mtime) => {
    fs.statSync(path);
    fs.setAttrSync(path, follow, 'atime', atime * 1000);
    fs.setAttrSync(path, follow, 'mtime', mtime * 1000);
  };

  const operations = {
    stat: ({ path }) => described(fs.statSync(path), path),
    lstat: ({ path }) => described(fs.lstatSync(path), path),
    fstat: ({ fd }) => described(fs.statSync(held(fd).path), held(fd).path),
    statfs: () => ({ type: 0, bsize: BLOCK, blocks: 1 << 20, bfree: 1 << 19, bavail: 1 << 19, files: 1 << 20, ffree: 1 << 19 }),
    access: ({ path, mode }) => {
      const info = fs.statSync(path);
      if (mode & 1 && (info.mode & S_IFMT) === S_IFREG && !(info.mode & 0o111)) throw refuse('EACCES', 'permission denied, access', path);
    },
    readdir: ({ path, recursive }) => walk(path, recursive),
    mkdir,
    mkdtemp: ({ path }) => fs.mkdtempSync(path),
    rm: ({ path, recursive, force }) => {
      const info = found(path);
      if (!info) {
        if (!force) throw refuse('ENOENT', 'no such file or directory, rm', path);
        return;
      }
      if ((info.mode & S_IFMT) === S_IFDIR && !recursive) throw refuse('EISDIR', 'is a directory, rm', path);
      fs.rmSync(path, { recursive, force });
    },
    rmdir: ({ path }) => fs.rmSync(path),
    unlink: ({ path }) => fs.unlinkSync(path),
    rename: ({ path, to }) => fs.renameSync(path, to),
    copy: ({ path, to, exclusive }) => {
      if (exclusive && found(to)) throw refuse('EEXIST', 'file already exists, copy', to);
      fs.writeFileSync(to, fs.readFileSync(path));
      fs.setAttrSync(to, true, 'mode', fs.statSync(path).mode);
    },
    cp: ({ path, to, ...options }) => tree(path, to, options),
    link: ({ path, to }) => fs.linkSync(path, to),
    symlink: ({ path, target }) => fs.symlinkSync(target, path),
    readlink: ({ path }) => fs.readlinkSync(path),
    realpath: ({ path }) => fs.realpathSync(path),
    chmod: ({ path, mode }) => {
      fs.statSync(path);
      fs.setAttrSync(path, true, 'mode', mode);
    },
    fchmod: ({ fd, mode }) => {
      fs.setAttrSync(held(fd).path, true, 'mode', mode);
    },
    chown: ({ path, uid, gid, link }) => {
      fs.setAttrSync(path, !link, 'uid', uid);
      fs.setAttrSync(path, !link, 'gid', gid);
    },
    fchown: ({ fd, uid, gid }) => {
      fs.setAttrSync(held(fd).path, true, 'uid', uid);
      fs.setAttrSync(held(fd).path, true, 'gid', gid);
    },
    utimes: ({ path, atime, mtime, link }) => times(path, !link, atime, mtime),
    futimes: ({ fd, atime, mtime }) => times(held(fd).path, true, atime, mtime),
    truncate: ({ path, length }) => {
      const fd = openAt(path, O_RDWR);
      try {
        fs.truncateSync(fd, length);
      } finally {
        close(fd);
      }
    },
    ftruncate: ({ fd, length }) => {
      held(fd);
      fs.truncateSync(fd, length);
    },
    fsync: ({ fd }) => {
      held(fd);
    },
    open: ({ path, flags, mode }) => openAt(path, flags, mode),
    close: ({ fd }) => close(fd),
    pwrite: ({ fd, position }, body) => pwrite(fd, body, position),
  };

  const bytes = {
    readfile,
    readall: ({ fd }) => drain(fd),
    pread: ({ fd, length, position }) => pread(fd, length, position),
  };

  return async (op, args, body) => {
    try {
      if (READING.has(op) && typeof args?.path === 'string') await fs.refreshFolderPath(args.path, args.recursive === true);
      if (Object.hasOwn(bytes, op)) return { result: null, body: new Uint8Array(bytes[op](args)) };
      if (op === 'writeall') pwrite(args.fd, body, null);
      else if (op === 'writefile') writefile(args, body);
      else if (!Object.hasOwn(operations, op)) throw refuse('EINVAL', 'unknown operation', op);
      const result = Object.hasOwn(operations, op) ? operations[op](args, body) : null;
      if (CHANGING.has(op)) await flush();
      return { result: result ?? null, body: NOTHING };
    } catch (error) {
      const code = ERRNO[error.code] ? error.code : 'EINVAL';
      return { error: { code, errno: ERRNO[code], message: error.message }, body: NOTHING };
    }
  };
};

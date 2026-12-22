import { posix } from 'gm-lib';
import { readdirSync, readFileSync, readlinkSync } from './shims/fs.js';
import { codeOf, linkOf } from './shell-paths.js';

const ERRNO = { EACCES: 2, EINVAL: 28, EISDIR: 31, ELOOP: 32, ENOENT: 44, ENOTDIR: 54 };
const OWN_FOLDERS = new Set(['dev', 'proc']);

const pageFiles = (FS) => {
  const guarded = (run) => {
    try {
      return run();
    } catch (error) {
      throw new FS.ErrnoError(ERRNO[codeOf(error)] ?? ERRNO.ENOENT);
    }
  };
  const nodeFor = (parent, name, path) => {
    const info = linkOf(path);
    if (!info) throw new FS.ErrnoError(ERRNO.ENOENT);
    return Object.assign(FS.createNode(parent, name, info.mode, 0), { page: path, node_ops, stream_ops });
  };
  const node_ops = {
    getattr: (node) => {
      const info = linkOf(node.page);
      if (!info) throw new FS.ErrnoError(ERRNO.ENOENT);
      return { dev: 1, ino: node.id, mode: info.mode, nlink: 1, uid: info.uid ?? 0, gid: info.gid ?? 0, rdev: 0, size: info.size, atime: info.mtime, mtime: info.mtime, ctime: info.mtime, blksize: 4096, blocks: Math.ceil(info.size / 512) };
    },
    lookup: (parent, name) => nodeFor(parent, name, posix.join(parent.page, name)),
    readdir: (node) => ['.', '..', ...guarded(() => readdirSync(node.page))],
    readlink: (node) => guarded(() => readlinkSync(node.page)),
  };
  const stream_ops = {
    open: (stream) => {
      if (FS.isFile(stream.node.mode)) stream.held = guarded(() => readFileSync(stream.node.page));
    },
    read: (stream, buffer, offset, length, position) => {
      const part = stream.held.subarray(position, position + length);
      buffer.set(part, offset);
      return part.length;
    },
    llseek: (stream, offset, whence) => offset + (whence === 1 ? stream.position : whence === 2 ? stream.held.length : 0),
  };
  return { mount: ({ opts }) => nodeFor(null, '/', opts.path) };
};

export const mountPage = (FS) => {
  const type = pageFiles(FS);
  for (const name of readdirSync('/')) {
    if (OWN_FOLDERS.has(name)) continue;
    const path = `/${name}`;
    const info = linkOf(path);
    if (info?.isDirectory()) {
      FS.mkdirTree(path);
      FS.mount(type, { path }, path);
    } else if (info?.isSymbolicLink()) FS.symlink(readlinkSync(path), path);
    else if (info?.isFile()) FS.writeFile(path, readFileSync(path));
  }
};

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from './shims/fs.js';
import { posix } from './shims/path.js';

const WORKSPACE = '/workspace';
const MAX_READ_BYTES = 5 * 1024 * 1024;

const resolve = (path) => posix.resolve(WORKSPACE, String(path ?? ''));

const decode = (bytes) => new TextDecoder('utf-8', { fatal: false }).decode(bytes);

export const fsOp = ({ op, path, content, offset, limit }) => {
  const target = resolve(path);
  if (op === 'read') {
    const info = statSync(target, { throwIfNoEntry: false });
    if (!info) throw new Error(`ENOENT: no such file or directory: ${target}`);
    if (info.isDirectory()) throw new Error(`EISDIR: ${target} is a directory; use ls`);
    if (info.size > MAX_READ_BYTES) throw new Error(`${target} is ${info.size} bytes; read it in slices with bash (head, sed -n, grep)`);
    return { path: target, text: decode(readFileSync(target)) };
  }
  if (op === 'write') {
    mkdirSync(posix.dirname(target), { recursive: true });
    const created = !existsSync(target);
    writeFileSync(target, String(content ?? ''));
    return { path: target, created, bytes: new TextEncoder().encode(String(content ?? '')).length };
  }
  if (op === 'list') {
    const info = statSync(target, { throwIfNoEntry: false });
    if (!info) throw new Error(`ENOENT: no such file or directory: ${target}`);
    if (!info.isDirectory()) return { path: target, entries: [posix.basename(target)] };
    const entries = readdirSync(target, { withFileTypes: true }).map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name)).sort();
    return { path: target, entries: entries.slice(offset ?? 0, limit === undefined ? undefined : (offset ?? 0) + limit), total: entries.length };
  }
  if (op === 'exists') return { path: target, exists: existsSync(target) };
  throw new Error(`unknown file operation: ${op}`);
};

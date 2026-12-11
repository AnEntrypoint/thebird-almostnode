import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from './shims/fs.js';
import { posix } from './shims/path.js';

const WORKSPACE = '/workspace';
const MAX_READ_BYTES = 5 * 1024 * 1024;

const resolve = (path) => posix.resolve(WORKSPACE, String(path ?? ''));

const decode = (bytes) => new TextDecoder('utf-8', { fatal: false }).decode(bytes);

const SKIPPED = new Set(['node_modules', '.git', '.thebird', '.fx', 'build', 'dist']);

const walk = (root, includeIgnored, limit) => {
  const files = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (files.length >= limit) return;
      if (!includeIgnored && (SKIPPED.has(entry.name) || entry.name.startsWith('.'))) continue;
      const full = posix.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else files.push(posix.relative(root, full));
    }
  };
  visit(root);
  return files;
};

export const fsOp = ({ op, path, content, offset, limit, includeIgnored }) => {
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
  if (op === 'walk') {
    const info = statSync(target, { throwIfNoEntry: false });
    if (!info) throw new Error(`ENOENT: no such file or directory: ${target}`);
    if (!info.isDirectory()) return { path: target, files: [posix.basename(target)], base: posix.dirname(target) };
    return { path: target, base: target, files: walk(target, includeIgnored === true, limit ?? 20000) };
  }
  if (op === 'stat') {
    const info = statSync(target, { throwIfNoEntry: false });
    return { path: target, exists: Boolean(info), directory: info ? info.isDirectory() : false, size: info ? info.size : 0 };
  }
  if (op === 'exists') return { path: target, exists: existsSync(target) };
  throw new Error(`unknown file operation: ${op}`);
};

import { dirname, resolve } from './shims/path.js';
import { codedError } from '../arg-errors.js';
import { withoutMark } from './module-source.js';

const MISSING = Object.freeze({ exists: false, type: 'none' });
const KINDS = new Set(['module', 'commonjs']);

export const FILE = 0;
export const FOLDER = 1;
export const NOTHING = -2;

export const createPackageFiles = (vfs) => {
  const read = new Map();
  const scopes = new Map();
  let stats = null;
  let depth = 0;

  const look = (path) => {
    try {
      if (!vfs.existsSync(path)) return NOTHING;
      return vfs.statSync(path).isDirectory() ? FOLDER : FILE;
    } catch {
      return NOTHING;
    }
  };

  const statOf = (path) => {
    if (stats === null) return look(path);
    if (!stats.has(path)) stats.set(path, look(path));
    return stats.get(path);
  };

  const readPackage = (path, base) => {
    if (read.has(path)) return read.get(path);
    if (statOf(path) !== FILE) return MISSING;
    let data;
    try {
      data = JSON.parse(withoutMark(vfs.readFileSync(path, 'utf8')));
    } catch (cause) {
      throw codedError(Error, 'ERR_INVALID_PACKAGE_CONFIG', `Invalid package config ${path}${base ? ` while importing ${base}` : ''}.`, { cause });
    }
    const text = (value) => (typeof value === 'string' ? value : undefined);
    const made = data === null || typeof data !== 'object' ? { exists: true, path, type: 'none' } : { exists: true, path, name: text(data.name), main: text(data.main), type: KINDS.has(data.type) ? data.type : 'none', exports: data.exports, imports: data.imports !== null && typeof data.imports === 'object' ? data.imports : undefined };
    read.set(path, made);
    return made;
  };

  const nearest = (file) => {
    const folder = dirname(file);
    if (scopes.has(folder)) return scopes.get(folder);
    let at = folder;
    let found = MISSING;
    for (;;) {
      if (!at.endsWith('/node_modules')) {
        found = readPackage(resolve(at, 'package.json'));
        if (found.exists) break;
      }
      if (at === '/') break;
      at = dirname(at);
    }
    if (found.exists) scopes.set(folder, found);
    return found;
  };

  return {
    statOf,
    readPackage,
    nearest,
    realPath: (path) => vfs.realpathSync(path),
    readText: (path) => vfs.readFileSync(path, 'utf8'),
    readBytes: (path) => vfs.readFileSync(path),
    remembering: (work) => {
      if (depth === 0) stats = new Map();
      depth += 1;
      try {
        return work();
      } finally {
        depth -= 1;
        if (depth === 0) stats = null;
      }
    },
  };
};

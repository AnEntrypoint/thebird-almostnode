import { builtinModules } from './engine/index.js';

export const ERRNO = { ENOENT: -2, EACCES: -13, ETIMEDOUT: -110, ENOBUFS: -105 };
const DEFAULT_PATH = '/usr/bin:/bin';

export const findProgram = (fs, file, path, cwd) => {
  const { resolve } = builtinModules.path;
  const problem = (where) => {
    const info = fs.statSync(where, { throwIfNoEntry: false });
    if (!info) return 'ENOENT';
    if (info.isDirectory()) return 'EACCES';
    try {
      fs.accessSync(where, fs.constants.X_OK);
      return null;
    } catch {
      return 'EACCES';
    }
  };
  if (file.includes('/')) {
    const where = resolve(cwd, file);
    return { where, code: problem(where) };
  }
  let code = 'ENOENT';
  for (const folder of (path ?? DEFAULT_PATH).split(':')) {
    const where = resolve(cwd, folder || '.', file);
    const found = problem(where);
    if (found === null) return { where, code: null };
    if (found === 'EACCES') code = found;
  }
  return { where: null, code };
};

import { posix } from 'gm-lib';
import { booleanArg, codedError } from './node-errors.js';
import { systemError } from './node-fs-values.js';
import { pathName } from './node-fs-api.js';

const BOOLEANS = ['dereference', 'errorOnExist', 'force', 'preserveTimestamps', 'recursive', 'verbatimSymlinks'];

const refusals = {
  same: (from, to) => ['ERR_FS_CP_EINVAL', 'src and dest cannot be the same', 'Invalid src or dest', 'EINVAL', 22, `src and dest cannot be the same`, to],
  inside: (from, to) => ['ERR_FS_CP_EINVAL', `Cannot copy ${from}/ to a subdirectory of self ${to}`, 'Invalid src or dest', 'EINVAL', 22, `cannot copy ${from} to a subdirectory of self ${to}`, to],
  ontoDirectory: (from, to) => ['ERR_FS_CP_NON_DIR_TO_DIR', `Cannot overwrite directory ${to} with non-directory ${from}`, 'Cannot overwrite directory with non-directory', 'ENOTDIR', 20, `cannot overwrite directory ${to} with non-directory ${from}`, to],
  ontoFile: (from, to) => ['ERR_FS_CP_DIR_TO_NON_DIR', `Cannot overwrite non-directory ${to} with directory ${from}`, 'Cannot overwrite non-directory with directory', 'EISDIR', 21, `cannot overwrite non-directory ${to} with directory ${from}`, to],
  directory: (from) => ['ERR_FS_EISDIR', `Recursive option not enabled, cannot copy a directory: ${from}/`, 'Path is a directory', 'EISDIR', 21, `${from} is a directory (not copied)`, from],
};

const refusal = (kind, from, to, promised) => {
  const [code, plain, prefix, errnoCode, errno, message, path] = refusals[kind](from, to);
  if (promised) return systemError(code, prefix, { message, path, syscall: 'cp', errno, code: errnoCode });
  return codedError(Error, code, kind === 'same' ? `${plain} ${to}` : plain);
};

export const copyWith = (shim, where, promised) => (source, destination, options = {}) => {
  for (const name of BOOLEANS) if (options?.[name] !== undefined) booleanArg(options[name], `options.${name}`);
  const { filter, dereference = false, errorOnExist = false, force = true, preserveTimestamps = false, recursive = false, verbatimSymlinks = false, mode = 0 } = options ?? {};
  const from = pathName(source, 'src');
  const to = pathName(destination, 'dest');
  const read = dereference ? shim.statSync : shim.lstatSync;
  const quiet = { throwIfNoEntry: false };

  const copyLink = (path, dest) => {
    const target = shim.readlinkSync(path);
    if (shim.lstatSync(dest, quiet)) shim.unlinkSync(dest);
    shim.symlinkSync(verbatimSymlinks || target.startsWith('/') ? target : posix.resolve(posix.dirname(where(path)), target), dest);
  };
  const copyFile = (path, dest, info, existing) => {
    if (existing) {
      if (errorOnExist && !force) throw systemError('ERR_FS_CP_EEXIST', 'Target already exists', { message: `${dest} already exists`, path: dest, syscall: 'cp', errno: 17, code: 'EEXIST' });
      if (!force) return;
    }
    shim.copyFileSync(path, dest, mode);
    if (preserveTimestamps) shim.utimesSync(dest, info.atime, info.mtime);
  };
  const copy = (path, dest) => {
    if (filter && !filter(path, dest)) return;
    const info = read(path);
    const existing = shim.statSync(dest, quiet);
    if (info.isDirectory()) {
      if (!recursive) throw refusal('directory', path, dest, promised);
      if (existing && !existing.isDirectory()) throw refusal('ontoFile', path, dest, promised);
      if (!existing) shim.mkdirSync(dest, { recursive: true, mode: info.mode & 0o7777 });
      for (const name of shim.readdirSync(path)) copy(posix.join(path, name), posix.join(dest, name));
      return;
    }
    if (existing?.isDirectory()) throw refusal('ontoDirectory', path, dest, promised);
    shim.mkdirSync(posix.dirname(dest), { recursive: true });
    if (info.isSymbolicLink()) copyLink(path, dest);
    else copyFile(path, dest, info, existing);
  };

  const info = read(from);
  if (where(from) === where(to)) throw refusal('same', from, to, promised);
  if (info.isDirectory() && where(to).startsWith(`${where(from)}/`)) throw refusal('inside', from, to, promised);
  copy(from, to);
};

import { posix } from 'gm-lib';
import { lstatSync, statSync } from './shims/fs.js';

const REASONS = {
  EACCES: 'Permission denied',
  EBUSY: 'Device or resource busy',
  EEXIST: 'File exists',
  EINVAL: 'Invalid argument',
  EISDIR: 'Is a directory',
  ELOOP: 'Too many levels of symbolic links',
  ENAMETOOLONG: 'File name too long',
  ENOENT: 'No such file or directory',
  ENOTDIR: 'Not a directory',
  ENOTEMPTY: 'Directory not empty',
  EPERM: 'Operation not permitted',
  EROFS: 'Read-only file system',
};

export const MISSING = REASONS.ENOENT;

export const codeOf = (error) => error?.code ?? /\bE[A-Z]{3,}\b/.exec(error?.message ?? '')?.[0] ?? null;

export const reasonOf = (error) => REASONS[codeOf(error)] ?? error?.message ?? String(error);

const quietly = (read) => (path) => {
  try {
    return read(path, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
};

export const infoOf = quietly(statSync);

export const linkOf = quietly(lstatSync);

export const pathOf = (ctx, name) => (name.startsWith('/') ? posix.normalize(name) : posix.join(ctx.cwd, name)).replace(/(.)\/+$/, '$1');

const infoFrom = async (read, path) => {
  try {
    return { info: await read(path) };
  } catch (error) {
    return { code: codeOf(error) };
  }
};

const blocked = async (ctx, path) => {
  for (let parent = posix.dirname(path); ; parent = posix.dirname(parent)) {
    const { info } = await infoFrom((one) => ctx.fs.stat(one), parent);
    if (info) return info.isDirectory ? null : REASONS.ENOTDIR;
    if (parent === '/') return null;
  }
};

export const look = async (ctx, name, { follow = true } = {}) => {
  if (name === '') return { path: null, info: null, reason: MISSING };
  const path = pathOf(ctx, name);
  const slashed = /.\/$/.test(name);
  const { info, code } = await infoFrom((one) => (follow || slashed ? ctx.fs.stat(one) : ctx.fs.lstat(one)), path);
  if (!info) return { path, info: null, reason: code && code !== 'ENOENT' ? REASONS[code] ?? code : (await blocked(ctx, path)) ?? MISSING };
  if (slashed && !info.isDirectory) return { path, info: null, reason: REASONS.ENOTDIR };
  return { path, info, reason: null };
};

export const millis = (info) => info.mtimeMs ?? info.mtime.getTime();

export const lastPart = (name) => name.replace(/(.)\/+$/, '$1').split('/').at(-1) || '/';

export const beneath = (folder, name) => (folder.endsWith('/') ? `${folder}${name}` : `${folder}/${name}`);

export const childrenOf = async (ctx, path) => (await ctx.fs.readdir(path)).sort((one, two) => (one < two ? -1 : one > two ? 1 : 0));

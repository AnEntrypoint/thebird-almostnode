import posixPath from 'npm:path-browserify';
import { process } from './process.js';

const cwd = () => process.cwd();
const resolve = (...parts) => {
  const all = [cwd(), ...parts];
  return posixPath.resolve(...all);
};
const relative = (from, to) => posixPath.relative(resolve(from), resolve(to));
const escaped = /[.+^${}()|[\]\\]/g;
const matchesGlob = (path, pattern) => new RegExp(`^${pattern.replace(escaped, '\\$&').replaceAll('**/', '(?:.*/)?').replaceAll('**', '.*').replace(/(?<!\.)\*/g, '[^/]*').replaceAll('?', '[^/]')}$`).test(path);

const make = () => ({ ...posixPath, resolve, relative, matchesGlob, toNamespacedPath: (path) => path, sep: '/', delimiter: ':' });
export const posix = make();
export const win32 = make();
posix.posix = win32.posix = posix;
posix.win32 = win32.win32 = win32;

export const { join, normalize, isAbsolute, dirname, basename, extname, format, parse, sep, delimiter, toNamespacedPath } = posix;
export { resolve, relative, matchesGlob };
export default posix;

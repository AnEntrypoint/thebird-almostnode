import { win32 } from './path.js';

export const { join, normalize, isAbsolute, dirname, basename, extname, format, parse, sep, delimiter, resolve, relative, matchesGlob, toNamespacedPath, posix } = win32;
export { win32 };
export default win32;

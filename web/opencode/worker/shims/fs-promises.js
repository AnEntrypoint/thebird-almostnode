import { promises } from './fs.js';

export const { stat, lstat, statfs, access, readdir, readFile, writeFile, appendFile, mkdir, mkdtemp, rm, rmdir, unlink, rename, copyFile, cp, link, symlink, readlink, realpath, chmod, lchmod, chown, lchown, utimes, lutimes, truncate, open, opendir, watch, constants, exists } = promises;
export default promises;

import * as os from './os.js';
import { fs } from './vfs.js';
import { tup } from './core.js';

export const rmtree = (path, ignore_errors = false) => {
  const full = os.resolved(path);
  const info = fs.stat(full);
  if (!info) {
    if (ignore_errors) return;
    fs.list(full);
  }
  for (const name of fs.list(full)) {
    const child = `${full}/${name}`;
    if (fs.stat(child).dir) rmtree(child, ignore_errors);
    else fs.unlink(child);
  }
  fs.rmdir(full);
};
export const disk_usage = () => {
  const out = tup(2 ** 32, 0, 2 ** 32);
  out.total = out[0];
  out.used = out[1];
  out.free = out[2];
  return out;
};
export const which = () => null;
export const copyfile = (a, b) => fs.write(os.resolved(b), fs.read(os.resolved(a)).slice());
export const copy = copyfile;
export const copy2 = copyfile;

import { BlockingIOError } from './core.js';
import { descriptor } from './os.js';
import { fs } from './vfs.js';

export const LOCK_SH = 1;
export const LOCK_EX = 2;
export const LOCK_NB = 4;
export const LOCK_UN = 8;
const WAIT_MS = 10;

export const flock = (fd, operation) => {
  const file = descriptor(fd);
  file.release?.();
  file.release = null;
  if (operation & LOCK_UN || !fs.lock) return;
  for (;;) {
    file.release = fs.lock(file.path);
    if (file.release) return;
    if (operation & LOCK_NB) throw new BlockingIOError(11, 'Resource temporarily unavailable');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, WAIT_MS);
  }
};

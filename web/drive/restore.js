import { existsSync, flushFs, mkdirSync, rmSync, writeFileSync } from './disk.js';
import { driveChannel } from './channel.js';

const FLAG = '/.thebird/restoring';
const lock = () => `${driveChannel()}:restore`;

export const restoring = () => existsSync(FLAG);

const lower = async () => {
  rmSync(FLAG, { force: true });
  await flushFs();
};

const flagged = async (work) => {
  mkdirSync('/.thebird', { recursive: true });
  writeFileSync(FLAG, '');
  await flushFs();
  try {
    return await work();
  } finally {
    await lower();
  }
};

export const whileRestoring = (work) => (globalThis.navigator.locks ? navigator.locks.request(lock(), () => flagged(work)) : work());

export const forgetAbandoned = async () => {
  if (restoring()) await navigator.locks.request(lock(), { ifAvailable: true }, (free) => free && lower());
};

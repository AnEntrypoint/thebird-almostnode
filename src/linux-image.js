import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { digest, download, unkernelKey } from './unkernel.js';

const root = join(import.meta.dirname, '..');

export const IMAGE = 'debian.erofs';

export const imageKey = () => digest(unkernelKey(), join(root, 'scripts', 'linux-image'));

export const imageDir = () => join(root, '.thebird', 'linux', imageKey());

export const fetchReleased = async (dir = imageDir()) => {
  for (const name of ['packages.list', 'image.json', IMAGE]) if (!await download(`linux-image-${imageKey()}`, name, join(dir, name))) return false;
  return true;
};

export const linuxImage = async () => {
  if (!existsSync(join(imageDir(), IMAGE)) && !await fetchReleased()) throw new Error(`no Linux image ${imageKey()} is built or released: run npm run image`);
  return imageDir();
};

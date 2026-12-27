import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { linuxImage } from '../src/linux-image.js';
import { COMMIT, unkernelPackage, unkernelSource } from '../src/unkernel.js';

const guest = join(import.meta.dirname, 'guest');

const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: 'inherit' });

export const unkernelPage = () => {
  const source = unkernelSource(join(import.meta.dirname, '..', '.thebird', 'unkernel', COMMIT));
  if (!existsSync(join(source, 'web', 'node_modules'))) run('corepack', ['pnpm', 'install', '--frozen-lockfile', '--filter', './web'], source);
  return source;
};

export const prepare = async () => {
  await unkernelPackage();
  for (const name of readdirSync(guest).sort()) run(process.execPath, [join(guest, name)]);
  return { source: unkernelPage(), image: await linuxImage() };
};

if (import.meta.main) await prepare();

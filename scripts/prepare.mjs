import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { linuxImage, sdkVersion } from '../src/linux-image.js';

const REPOSITORY = 'https://github.com/pithings/unkernel';
const source = join(import.meta.dirname, '..', '.thebird', 'unkernel', sdkVersion);
const guest = join(import.meta.dirname, 'guest');

const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: 'inherit' });

export const unkernelPage = () => {
  if (!existsSync(join(source, '.git'))) run('git', ['-c', 'advice.detachedHead=false', 'clone', '--quiet', '--depth', '1', '--branch', `v${sdkVersion}`, REPOSITORY, source]);
  if (!existsSync(join(source, 'web', 'node_modules'))) run('corepack', ['pnpm', 'install', '--frozen-lockfile', '--filter', './web'], source);
  return source;
};

export const prepare = async () => {
  for (const name of readdirSync(guest).sort()) run(process.execPath, [join(guest, name)]);
  return { source: unkernelPage(), image: await linuxImage() };
};

if (import.meta.main) await prepare();

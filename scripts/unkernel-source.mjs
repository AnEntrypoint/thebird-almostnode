import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sdkVersion } from '../src/linux-image.js';

const REPOSITORY = 'https://github.com/pithings/unkernel';
const folder = fileURLToPath(new URL(`../.thebird/unkernel/${sdkVersion}`, import.meta.url));

const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: 'inherit' });

export const unkernelSource = () => {
  if (!existsSync(join(folder, '.git'))) run('git', ['-c', 'advice.detachedHead=false', 'clone', '--quiet', '--depth', '1', '--branch', `v${sdkVersion}`, REPOSITORY, folder]);
  return folder;
};

export const unkernelPage = () => {
  const source = unkernelSource();
  if (!existsSync(join(source, 'web', 'node_modules'))) run('corepack', ['pnpm', 'install', '--frozen-lockfile', '--filter', './web'], source);
  return source;
};

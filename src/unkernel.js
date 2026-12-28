import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export const COMMIT = 'd2489fc27c5853fcf9c4b174d7c8b3e1229e6c88';
export const REPOSITORY = 'https://github.com/pithings/unkernel';
const RELEASES = 'https://github.com/AnEntrypoint/thebird-almostnode/releases/download';
const ATTEMPTS = 4;
const root = join(import.meta.dirname, '..');

export const digest = (seed, recipe) => readdirSync(recipe).filter((name) => name !== 'release.sh').sort()
  .reduce((hash, name) => hash.update(readFileSync(join(recipe, name))), createHash('sha256').update(seed)).digest('hex').slice(0, 16);

export const unkernelKey = () => digest(COMMIT, join(root, 'scripts', 'unkernel'));

const built = () => join(root, '.thebird', 'unkernel-package', unkernelKey());

const fetched = async (url, file) => {
  const response = await fetch(url);
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`${response.url} answered ${response.status}`);
  mkdirSync(dirname(file), { recursive: true });
  await pipeline(response.body, createWriteStream(`${file}.part`));
  renameSync(`${file}.part`, file);
  return true;
};

export const download = async (tag, name, file) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fetched(`${RELEASES}/${tag}/${name}`, file);
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      console.warn(`${name} of ${tag}: ${error.cause?.message ?? error.message}, asking again`);
      await sleep(attempt * 1000);
    }
  }
};

const released = async (name) => {
  const file = join(built(), name);
  if (existsSync(file)) return file;
  const tag = `unkernel-${unkernelKey()}`;
  const sums = join(built(), 'SHA256SUMS');
  const unchecked = `${file}.unchecked`;
  if (!await download(tag, 'SHA256SUMS', sums) || !await download(tag, name, unchecked)) throw new Error(`unkernel ${COMMIT.slice(0, 7)} is not built here and not released as ${tag}: run npm run unkernel (README.md, "Build unkernel", lists the tools it needs)`);
  const sum = createHash('sha256').update(readFileSync(unchecked)).digest('hex');
  if (!readFileSync(sums, 'utf8').split('\n').includes(`${sum}  ${name}`)) throw new Error(`${name} of ${tag} does not match its checksum`);
  renameSync(unchecked, file);
  return file;
};

export const unkernelDir = () => join(built(), 'package');

export const unkernelPackage = async () => {
  if (!existsSync(unkernelDir())) {
    const archive = await released('unkernel.tgz');
    const part = `${unkernelDir()}.part`;
    mkdirSync(part, { recursive: true });
    execFileSync('tar', ['-xzf', archive, '-C', part, '--strip-components=1']);
    renameSync(part, unkernelDir());
  }
  return unkernelDir();
};

export const unkernelDistro = () => released('debian.erofs');

export const sdk = async () => import(pathToFileURL(join(await unkernelPackage(), 'dist', 'node.mjs')));

export const unkernelSource = (folder) => {
  if (!existsSync(join(folder, 'package.json'))) {
    const git = (...args) => execFileSync('git', ['-C', folder, ...args], { stdio: 'inherit' });
    mkdirSync(folder, { recursive: true });
    git('init', '--quiet');
    git('fetch', '--quiet', '--depth', '1', REPOSITORY, COMMIT);
    git('checkout', '--quiet', '--detach', 'FETCH_HEAD');
  }
  return folder;
};

if (import.meta.main) console.log(COMMIT, unkernelKey());

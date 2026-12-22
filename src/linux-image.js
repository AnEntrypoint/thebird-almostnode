import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { fetchDistro } from 'unkernel/node';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const recipe = join(root, 'scripts', 'linux-image');
const PIECES = ['build.mjs', 'layer.sh', 'pack.sh', 'packages.txt'];
const RELEASES = 'https://github.com/AnEntrypoint/thebird-almostnode/releases/download';

export const IMAGE_PATH = '/linux/debian.erofs';
export const IMAGE = 'debian.erofs';

export const sdkVersion = JSON.parse(readFileSync(join(root, 'node_modules', 'unkernel', 'package.json'), 'utf8')).version;

export const imageKey = () => PIECES.reduce((hash, name) => hash.update(readFileSync(join(recipe, name))), createHash('sha256').update(sdkVersion)).digest('hex').slice(0, 16);

export const imageDir = (projectRoot = root) => join(projectRoot, '.thebird', 'linux', imageKey());

export const fetchReleased = async (dir = imageDir()) => {
  for (const name of ['packages.list', 'image.json', IMAGE]) {
    const response = await fetch(`${RELEASES}/linux-image-${imageKey()}/${name}`);
    if (response.status === 404) return false;
    if (!response.ok) throw new Error(`${response.url} answered ${response.status}`);
    mkdirSync(dir, { recursive: true });
    await pipeline(response.body, createWriteStream(join(dir, `${name}.part`)));
    renameSync(join(dir, `${name}.part`), join(dir, name));
  }
  return true;
};

let fetching = null;

export const linuxImage = async (projectRoot) => {
  const dir = imageDir(projectRoot);
  if (!existsSync(join(dir, IMAGE))) {
    fetching ??= fetchReleased(dir).finally(() => (fetching = null));
    if (!await fetching) return fetchDistro('debian');
  }
  return join(dir, IMAGE);
};

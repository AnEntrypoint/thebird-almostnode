import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { constants, zstdCompressSync } from 'node:zlib';

const REPOSITORY = 'https://github.com/walidboulanouar/freefall.git';
const COMMIT = '9c4912dd4ae3ff9a6736c58af90fafb826fee931';
const PYTHON = '3.13';
const PLATFORMS = ['manylinux2014_aarch64', 'manylinux_2_28_aarch64', 'manylinux_2_34_aarch64'];
const NEEDED = ['anyio', 'certifi', 'h11', 'httpcore', 'httpx', 'idna', 'msgpack', 'pillow', 'python-socks', 'typing-extensions', 'websockets'];
const UNUSED = ['bin', 'msgpack/_cmsgpack*', 'PIL/_{avif,webp,imagingft,imagingcms}.*', 'pillow.libs/lib{avif,brotli,freetype,harfbuzz,lcms2,webpdemux,webpmux}*'];

const root = join(import.meta.dirname, '..', '..');
const out = join(root, '.thebird', 'guest', 'freefall');
const source = join(root, '.thebird', 'freefall');
const made = join(root, '.thebird', 'freefall-build');
const stamp = join(source, 'packed');
const quick = join(import.meta.dirname, '..', 'freefall');
const recipe = [import.meta.filename, ...globSync(join(quick, '*.py')).sort()].reduce((hash, file) => hash.update(readFileSync(file)), createHash('sha256')).digest('hex');

const run = (program, ...args) => execFileSync(program, args, { cwd: source, stdio: ['ignore', 'inherit', 'inherit'] });

if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== recipe) {
  rmSync(source, { recursive: true, force: true });
  mkdirSync(source, { recursive: true });
  run('git', 'init', '--quiet');
  run('git', 'fetch', '--quiet', '--depth=1', REPOSITORY, COMMIT);
  run('git', 'checkout', '--quiet', 'FETCH_HEAD');

  const pins = readFileSync(join(source, 'scripts', 'brain-lock.txt'), 'utf8').split(/\n(?=[a-z])/).filter((entry) => NEEDED.includes(entry.split('==')[0]));
  if (pins.length !== NEEDED.length) throw new Error(`freefall pins ${pins.length} of the ${NEEDED.length} packages it needs`);
  writeFileSync(join(source, 'pins.txt'), `${pins.join('\n')}\n`);
  rmSync(made, { recursive: true, force: true });
  run('python3', '-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--no-compile', '--no-deps', '--require-hashes', '--only-binary=:all:', '--python-version', PYTHON, ...PLATFORMS.flatMap((platform) => ['--platform', platform]), '--target', made, '--requirement', 'pins.txt');
  for (const file of globSync(UNUSED, { cwd: made })) rmSync(join(made, file), { recursive: true });
  cpSync(join(source, 'src', 'freefall'), join(made, 'freefall'), { recursive: true });
  cpSync(join(source, 'LICENSE'), join(made, 'freefall', 'LICENSE'));
  try {
    run(`python${PYTHON}`, '-I', '-B', join(quick, 'patterns.py'), made);
    cpSync(join(quick, 'sitecustomize.py'), join(made, 'sitecustomize.py'));
    run(`python${PYTHON}`, '-m', 'compileall', '-q', '-j', '0', '--invalidation-mode', 'unchecked-hash', '-s', made, made);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.warn(`There is no python${PYTHON} here, so freefall compiles itself in the machine at its first start.`);
  }

  const tar = execFileSync('tar', ['-c', '--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '-C', made, '.'], { maxBuffer: 1024 ** 3 });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `freefall-${createHash('sha256').update(tar).digest('hex').slice(0, 16)}.tar.zst`), zstdCompressSync(tar, { params: { [constants.ZSTD_c_compressionLevel]: 19 } }));
  writeFileSync(stamp, recipe);
}

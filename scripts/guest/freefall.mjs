import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { constants, zstdCompressSync } from 'node:zlib';

const REPOSITORY = 'https://github.com/walidboulanouar/freefall.git';
const COMMIT = '9c899c04a16f013cac4e5ec325580dcf4c4253e4';
const PYTHON = '3.13';
const PLATFORMS = ['manylinux2014_aarch64', 'manylinux_2_28_aarch64', 'manylinux_2_34_aarch64'];
const NEEDED = ['anyio', 'certifi', 'h11', 'httpcore', 'httpx', 'idna', 'msgpack', 'pillow', 'python-socks', 'typing-extensions', 'websockets'];
const UNUSED = ['bin', 'msgpack/_cmsgpack*', 'PIL/_{avif,webp,imagingft,imagingcms}.*', 'pillow.libs/lib{avif,brotli,freetype,harfbuzz,lcms2,webpdemux,webpmux}*'];
const EDITS = {
  'server/session.py': [
    ['if self.local and op in ("act", "decide") and not await', 'if op in ("act", "decide") and not await'],
    ['self.elements = ElementStore()', 'self.elements = ElementStore(lambda seq: self.emit("ax.wanted", frame_seq=seq))'],
  ],
  'elements.py': [
    ['def __init__(self) -> None:\n        self.latest', 'def __init__(self, want=None) -> None:\n        self.want = want\n        self.latest'],
    ['end = loop.time() + timeout\n', 'if self.want and not (self.latest and self.latest.frame_seq >= seq):\n            await self.want(seq)\n            timeout = 8\n        end = loop.time() + timeout\n'],
    ['or self.received == 0:', 'or self.received == 0 and not self.want:'],
  ],
  'safety/gate.py': [
    ['if under and risky(under):', String.raw`loses = re.compile(r"\b(discard|revert|overwrit|abandon|lose (\w+ ){0,3}(changes|work)|(changes|work) will be lost|(do not|don['’]?t) save|without saving|(close|quit) anyway)", re.I).search
        if under and (risky(under) or loses(under)):`],
    ['if any(risky(n) for n in names):', 'if any(risky(n) or loses(n) for n in names):'],
    ['if dialog and risky(dialog) and not BACKS_OUT', 'if dialog and (risky(dialog) or "overwrit" in dialog.lower() or loses(dialog) and element_name(el).lower() in ("yes", "ok", "continue")) and not BACKS_OUT'],
  ],
};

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
  for (const [name, edits] of Object.entries(EDITS)) {
    const file = join(made, 'freefall', name);
    writeFileSync(file, edits.reduce((text, [from, to]) => {
      if (!text.includes(from)) throw new Error(`freefall's ${name} no longer has: ${from}`);
      return text.replace(from, () => to);
    }, readFileSync(file, 'utf8')));
  }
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

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'web', 'vendor', 'ffmpeg');
const WRAPPER = '0.12.15';
const CORE = { version: '0.12.10', sha256: { 'ffmpeg-core.js': '', 'ffmpeg-core.wasm': '' } };
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

const work = mkdtempSync(join(tmpdir(), 'vendor-ffmpeg-'));
try {
  const fetchPackage = (spec) => {
    const dir = mkdtempSync(join(work, 'pkg-'));
    const tarball = execFileSync('npm', ['pack', spec, '--silent', '--pack-destination', dir], { encoding: 'utf8' }).trim().split('\n').at(-1);
    execFileSync('tar', ['-xzf', join(dir, tarball), '-C', dir]);
    return join(dir, 'package');
  };
  const wrapper = fetchPackage('@ffmpeg/ffmpeg@' + WRAPPER);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const files = readdirSync(join(wrapper, 'dist', 'esm')).filter((name) => name.endsWith('.js'));
  for (const name of files) writeFileSync(join(out, name), readFileSync(join(wrapper, 'dist', 'esm', name), 'utf8').replace(/\/\*\*[\s\S]*?\*\/\s*\n/g, '').replace(/^\s*\/\/.*\n/gm, '').replace(/ \/\/ eslint-disable-line/g, '').replace(/\/\* @vite-ignore \*\/ /g, ''));
  const core = fetchPackage('@ffmpeg/core@' + CORE.version);
  for (const name of Object.keys(CORE.sha256)) CORE.sha256[name] = sha(readFileSync(join(core, 'dist', 'esm', name)));
  writeFileSync(join(out, 'manifest.json'), JSON.stringify({
    generator: 'scripts/vendor-ffmpeg.mjs',
    wrapper: { package: '@ffmpeg/ffmpeg', version: WRAPPER, license: 'MIT', transform: 'comments removed, nothing else', files: Object.fromEntries(files.map((name) => [name, sha(readFileSync(join(out, name)))])) },
    core: { package: '@ffmpeg/core', version: CORE.version, license: 'GPL-2.0-or-later', sha256: CORE.sha256 },
  }, null, 2) + '\n');
  console.log('vendored @ffmpeg/ffmpeg ' + WRAPPER + ' (' + files.length + ' files); core ' + CORE.version + ' is fetched lazily and checked against the hashes in web/vendor/ffmpeg/manifest.json');
} finally {
  rmSync(work, { recursive: true, force: true });
}

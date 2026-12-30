import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PATCHES } from './opentui-wasm/patches.mjs';

const root = join(import.meta.dirname, '..');
const own = join(import.meta.dirname, 'opentui-wasm');
const made = join(root, '.thebird', 'opentui');
const OWN = ['patches.mjs', 'wasm.zig', 'single.zig', 'page-memory.c'];

export const pins = () => JSON.parse(readFileSync(join(own, 'source.json')));

const run = (command, args, cwd, env = {}) => execFileSync(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'inherit', 'inherit'] });

export const sourceOf = (name) => {
  const { repository, commit, paths } = pins()[name];
  const directory = join(made, `${name}-${commit.slice(0, 12)}`);
  const whole = join(directory, '.thebird-fetched');
  if (existsSync(whole)) return directory;
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  run('git', ['init', '-q'], directory);
  run('git', ['remote', 'add', 'origin', repository], directory);
  run('git', ['sparse-checkout', 'set', ...paths], directory);
  run('git', ['fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', commit], directory);
  run('git', ['checkout', '-q', 'FETCH_HEAD'], directory);
  writeFileSync(whole, commit);
  return directory;
};

const zig = () => {
  const { zig: version } = pins();
  const found = spawnSync('zig', ['version'], { encoding: 'utf8' });
  if (found.stdout?.trim() === version) return ['zig'];
  const venv = join(made, `zig-${version}`);
  const python = join(venv, 'bin', 'python');
  if (spawnSync(python, ['-m', 'ziglang', 'version'], { encoding: 'utf8' }).stdout?.trim() !== version) {
    rmSync(venv, { recursive: true, force: true });
    run('python3', ['-m', 'venv', venv], made);
    run(python, ['-m', 'pip', 'install', '-q', '--disable-pip-version-check', `ziglang==${version}`], made);
  }
  return [python, '-m', 'ziglang'];
};

const patch = (directory) => {
  for (const [file, from, to, count = 1] of PATCHES) {
    const path = join(directory, file);
    const text = readFileSync(path, 'utf8');
    const found = typeof from === 'string' ? text.split(from).length - 1 : (text.match(from) ?? []).length;
    if (found !== count) throw new Error(`${file}: expected ${count} of ${from}, found ${found}`);
    writeFileSync(path, typeof from === 'string' ? text.split(from).join(to) : text.replace(from, to));
  }
};

export const grammars = () => Object.entries(pins().grammars).map(([name, { url, sha256 }]) => {
  const file = join(made, 'grammars', name);
  const pinned = () => existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === sha256;
  if (!pinned()) {
    mkdirSync(dirname(file), { recursive: true });
    run('curl', ['-sSfL', '--retry', '3', '-o', file, url], made);
    if (!pinned()) throw new Error(`${url} is not the pinned file`);
  }
  return { name, url, file };
});

export const wasm = () => {
  const { zig: compiler, opentui } = pins();
  const key = OWN.reduce((hash, name) => hash.update(readFileSync(join(own, name))), createHash('sha256').update(readFileSync(import.meta.filename)).update(JSON.stringify([compiler, opentui]))).digest('hex').slice(0, 16);
  const built = join(made, `opentui-${key}.wasm`);
  if (existsSync(built)) return built;
  const work = join(made, 'work');
  rmSync(work, { recursive: true, force: true });
  cpSync(join(sourceOf('opentui'), 'packages', 'native'), work, { recursive: true });
  run('sh', ['scripts/prepare-zig-deps.sh'], work);
  patch(work);
  copyFileSync(join(own, 'wasm.zig'), join(work, 'wasm.zig'));
  for (const name of ['single.zig', 'page-memory.c']) copyFileSync(join(own, name), join(work, 'src', name));
  const [command, ...args] = zig();
  run(command, [...args, 'build', '--build-file', 'wasm.zig', '--cache-dir', join(made, 'cache')], work, { ZIG_GLOBAL_CACHE_DIR: join(made, 'global') });
  copyFileSync(join(work, 'zig-out', 'bin', 'opentui.wasm'), `${built}.part`);
  renameSync(`${built}.part`, built);
  rmSync(work, { recursive: true, force: true });
  return built;
};

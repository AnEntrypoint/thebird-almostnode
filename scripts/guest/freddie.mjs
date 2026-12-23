import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const REPOSITORY = 'https://github.com/AnEntrypoint/freddie.git';
const COMMIT = '3c766aaba500e21840dc797883e7e8cd333cb2fe';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = join(root, '.thebird', 'guest', 'freddie');
const made = join(root, '.thebird', 'freddie-build');

const run = (cwd, program, ...args) => execFileSync(program, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'] });

const checkout = () => {
  const dir = join(root, '.thebird', 'freddie');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    run(dir, 'git', 'init', '--quiet');
    run(dir, 'git', 'remote', 'add', 'origin', REPOSITORY);
  }
  run(dir, 'git', 'fetch', '--quiet', '--depth=1', 'origin', COMMIT);
  run(dir, 'git', 'checkout', '--quiet', '--force', 'FETCH_HEAD');
  run(dir, 'corepack', 'pnpm', 'install', '--frozen-lockfile');
  return dir;
};

const bundleGm = async (freddie) => {
  const gm = dirname(createRequire(join(freddie, 'packages', 'core', 'agent-gm', 'package.json')).resolve('gm-lib/package.json'));
  await build({ entryPoints: [join(gm, 'src', 'node', 'cli.js')], outdir: join(made, 'gm', 'src', 'node'), bundle: true, splitting: true, minify: true, format: 'esm', platform: 'node', target: 'node24' });
  for (const file of ['package.json', join('bin', 'gm.js')]) cpSync(join(gm, file), join(made, 'gm', file));
};

const local = process.env.FREDDIE_REPO;
const stamp = join(out, 'commit');
if (local !== undefined || !existsSync(stamp) || readFileSync(stamp, 'utf8') !== COMMIT) {
  rmSync(made, { recursive: true, force: true });
  const freddie = local ?? checkout();
  run(freddie, 'node', 'scripts/binary/build.mjs', '--minify', '--target', 'linux', '--arch', 'arm64', '--script', made);
  await bundleGm(freddie);
  writeFileSync(join(made, 'commit'), COMMIT);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(dirname(out), { recursive: true });
  renameSync(made, out);
}

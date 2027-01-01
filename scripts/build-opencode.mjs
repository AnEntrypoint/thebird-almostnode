import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { bundleScreen } from './opencode-tui.mjs';
import { bundleGui, PIN as GUI_PIN } from './opencode-gui.mjs';

const root = join(import.meta.dirname, '..');
const source = join(root, 'web', 'opencode', 'worker');
const pin = join(root, 'scripts', 'opencode-pin');
const shims = join(source, 'shims');
const made = join(root, '.thebird', 'opencode-build');
const out = join(root, 'web', 'vendor', 'opencode');
const LOCKED = ['package.json', 'package-lock.json'];
const SCREEN = ['opencode-tui.mjs', 'opentui.mjs', 'opentui-wasm'];
const PAGE_GUI = [join(import.meta.dirname, 'opencode-gui.mjs'), GUI_PIN];
const IMPORTED = ['opencode/assets.js', 'shell-notes.js', 'vendor/birdman/client.js'];
const FIRST_START = /^(worker|tui|parser|opentui)\.gzip$|^sqlite3\.wasm$|^grammars\/(tree-sitter\.wasm$|assets\/markdown)/;

const SHIMS = {
  assert: undefined,
  async_hooks: 'async_hooks',
  buffer: 'buffer',
  child_process: 'child_process',
  crypto: 'crypto',
  events: 'events',
  fs: 'fs',
  'fs/promises': 'fs-promises',
  module: 'module',
  os: 'os',
  path: 'path',
  'path/posix': 'path',
  'path/win32': 'path-win32',
  process: 'process',
  stream: 'stream',
  'stream/consumers': 'stream-consumers',
  'stream/promises': 'stream-promises',
  'stream/web': 'stream-web',
  url: 'url',
  util: 'util',
  worker_threads: 'worker_threads',
};
const PACKAGES = { string_decoder: 'string_decoder' };
const ABSENT = /^(redis|@npmcli\/arborist|bun:.*|bun)$/;

const hashOf = (files) => files.reduce((hash, file) => hash.update(file).update(readFileSync(file)), createHash('sha256')).digest('hex');
const under = (path) => (statSync(path).isFile() ? [path] : readdirSync(path, { recursive: true }).map((name) => join(path, name)).filter((file) => statSync(file).isFile()).sort());
const sources = () => [import.meta.filename, ...PAGE_GUI, ...LOCKED.map((name) => join(pin, name)), ...SCREEN.flatMap((name) => under(join(import.meta.dirname, name))), ...under(source), ...under(join(root, 'web', 'opencode', 'tui')), ...IMPORTED.map((name) => join(root, 'web', ...name.split('/')))];
const stamped = (file, value) => existsSync(file) && readFileSync(file, 'utf8') === value;

const install = () => {
  const lock = hashOf(LOCKED.map((name) => join(pin, name)));
  const stamp = join(made, 'lock');
  if (stamped(stamp, lock)) return;
  rmSync(made, { recursive: true, force: true });
  mkdirSync(made, { recursive: true });
  for (const name of LOCKED) copyFileSync(join(pin, name), join(made, name));
  execFileSync('npm', ['ci', '--ignore-scripts', '--omit=optional', '--legacy-peer-deps', '--no-audit', '--no-fund'], { cwd: made, stdio: ['ignore', 'inherit', 'inherit'] });
  writeFileSync(stamp, lock);
};

const page = {
  name: 'page',
  setup(bundle) {
    const modules = join(made, 'node_modules');
    const installed = (path, kind) => bundle.resolve(path, { kind, resolveDir: made, pluginData: 'installed' });
    bundle.onResolve({ filter: /.*/ }, async ({ path, kind, importer, resolveDir, pluginData }) => {
      if (pluginData === 'installed' || path.startsWith('.') || path.startsWith('/')) return undefined;
      if (path.startsWith('npm:')) return installed(path.slice(4), kind);
      if (path.startsWith('unenv:')) return installed(`unenv/node/${path.slice(6)}`, kind);
      if (path.startsWith('shim:')) return { path: join(shims, `${path.slice(5)}.js`) };
      if (ABSENT.test(path)) return { path, namespace: 'absent' };
      if (path === '#global-roots') return { path: join(modules, '@opencode', 'util', 'dist', 'global-roots.js') };
      if (path === 'opencode-sdk-promise') return { path: join(modules, '@opencode', 'sdk', 'dist', 'internal', 'promise.js') };
      const bare = path.replace(/^node:/, '').replace(/\/$/, '');
      const builtin = path.startsWith('node:') || (builtinModules.includes(bare) && !(path.endsWith('/') && bare in PACKAGES));
      if (!builtin) return importer.startsWith(modules + sep) || resolveDir.startsWith(modules + sep) ? undefined : installed(path, kind);
      if (bare in PACKAGES) return installed(`${PACKAGES[bare]}/`, kind);
      const shim = SHIMS[bare];
      if (kind === 'require-call' || kind === 'require-resolve') return { path: shim ? `shim:${shim}` : `unenv:${bare}`, namespace: 'required' };
      return shim ? { path: join(shims, `${shim}.js`) } : installed(`unenv/node/${bare}`, kind);
    });
    bundle.onLoad({ filter: /.*/, namespace: 'required' }, ({ path }) => ({ contents: `const all = require(${JSON.stringify(path)}); module.exports = all.default ?? all;`, resolveDir: shims }));
    bundle.onLoad({ filter: /.*/, namespace: 'absent' }, ({ path }) => ({ contents: `const absent = () => { throw new Error(${JSON.stringify(`${path} is not part of the page's opencode`)}); }; module.exports = new Proxy(absent, { get: (target, key) => (key === '__esModule' ? false : absent) });` }));
  },
};

const MODEL_DEADLINE = /^var ((?:DEFAULT_TIMEOUT|LONG_HEADER_TIMEOUT|DEFAULT_CHUNK_TIMEOUT)_MS\d*) = \d+;$/gm;
const noModelDeadlines = {
  name: 'no-model-deadlines',
  setup(bundle) {
    let patched = 0;
    bundle.onLoad({ filter: /[\\/]@opencode[\\/]core[\\/]dist[\\/]chunks[\\/][^\\/]+\.js$/ }, ({ path }) => {
      const text = readFileSync(path, 'utf8');
      if (!text.includes('var longHeaderFamilies')) return undefined;
      const found = text.match(MODEL_DEADLINE)?.length ?? 0;
      patched += found;
      return { contents: text.replace(MODEL_DEADLINE, 'var $1 = false;'), loader: 'js' };
    });
    bundle.onEnd(() => (patched === 3 ? undefined : { errors: [{ text: `expected to turn off opencode's three model deadlines, turned off ${patched}` }] }));
  },
};

const listed = (directory) => {
  const names = readdirSync(directory, { recursive: true }).map((name) => name.split(sep).join('/')).filter((name) => statSync(join(directory, name)).isFile()).sort();
  return { version: hashOf(names.map((name) => join(directory, name))).slice(0, 16), first: names.filter((name) => FIRST_START.test(name)) };
};

const bundle = async () => {
  const built = `${out}.next`;
  rmSync(built, { recursive: true, force: true });
  mkdirSync(built, { recursive: true });
  const shared = {
    bundle: true,
    format: 'esm',
    platform: 'browser',
    conditions: ['workerd', 'browser'],
    supported: { using: false },
    banner: { js: 'Symbol.dispose??=Symbol.for("Symbol.dispose");Symbol.asyncDispose??=Symbol.for("Symbol.asyncDispose");' },
    inject: [join(shims, 'globals.js')],
    define: { global: 'globalThis', 'import.meta.url': 'self.name', __dirname: '"/opt/thebird/opencode"', __filename: '"/opt/thebird/opencode/worker.js"' },
    minify: true,
    keepNames: true,
    legalComments: 'none',
    logLevel: 'warning',
    plugins: [page],
  };
  await build({ ...shared, plugins: [noModelDeadlines, page], entryPoints: [join(source, 'worker.js')], outfile: join(built, 'worker.js') });
  await bundleScreen({ made, out: built, shared });
  rmSync(join(built, 'tui.js'));
  writeFileSync(join(built, 'worker.gzip'), gzipSync(readFileSync(join(built, 'worker.js')), { level: 9 }));
  rmSync(join(built, 'worker.js'));
  copyFileSync(join(made, 'node_modules', '@sqlite.org', 'sqlite-wasm', 'dist', 'sqlite3.wasm'), join(built, 'sqlite3.wasm'));
  bundleGui(built);
  writeFileSync(join(built, 'files.json'), `${JSON.stringify(listed(built))}\n`);
  return built;
};

const whole = () => hashOf(sources());
const stamp = join(made, 'built');

install();
if (!existsSync(join(out, 'worker.gzip')) || !existsSync(join(out, 'gui', 'index.html')) || !stamped(stamp, whole())) {
  const built = await bundle();
  rmSync(out, { recursive: true, force: true });
  mkdirSync(dirname(out), { recursive: true });
  renameSync(built, out);
  writeFileSync(stamp, whole());
}

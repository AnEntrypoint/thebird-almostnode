import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESBUILD_VERSION, loadEsbuild } from './esbuild-pin.mjs';
import { engineResolve } from './engine-pin/engine-resolve.mjs';
import { brotliGlue } from './engine-pin/brotli-glue.mjs';
import { jqGlue, roomyMemory } from './engine-pin/jq-glue.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pinDir = join(root, 'scripts', 'engine-pin');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const builder = { esbuild: ESBUILD_VERSION };

const bundle = async (options) => {
  const esbuild = await loadEsbuild();
  const { outputFiles } = await esbuild.build({ bundle: true, format: 'esm', platform: 'browser', target: 'es2022', write: false, ...options });
  return Buffer.from(outputFiles[0].contents);
};

const lockedPackages = (names) => {
  const { packages } = readJson(join(pinDir, 'package-lock.json'));
  return names.map((name) => {
    const entry = packages[`node_modules/${name}`];
    if (!entry) throw new Error(`${name} is not in scripts/engine-pin/package-lock.json`);
    return { name, version: entry.version, integrity: entry.integrity, license: entry.license ?? null };
  });
};

const KINDS = {
  git: {
    forbidden: /from\s*["']node:|require\(["']node:/m,
    async produce(name, row) {
      const repo = process.env[row.env] ?? join(root, '..', name);
      for (const needed of row.verbatim ? [row.entry] : [row.entry, 'node_modules']) {
        if (!existsSync(join(repo, needed))) throw new Error(`${name} has no ${needed} at ${repo}: set ${row.env} to ${row.verbatim ? 'a checkout' : 'an installed checkout (npm ci)'} of ${row.repo} main`);
      }
      const git = (...args) => execFileSync('git', args, { cwd: repo, maxBuffer: 1 << 26 });
      const commit = git('rev-parse', 'HEAD').toString().trim();
      if (row.verbatim) return { files: { [row.file]: git('show', `${commit}:${row.entry}`) }, head: { source: row.repo, commit } };
      const contents = await bundle({ absWorkingDir: repo, entryPoints: [row.entry], sourcemap: false, minify: false });
      return { files: { [row.file]: contents }, head: { source: row.repo, commit, builder } };
    },
  },
  npm: {
    forbidden: /\bfrom\s*["']node:(?!zlib)|\brequire\(["'](?:node:)?(?:fs|child_process|net|tls|os)["']\)/,
    async produce(name, row) {
      const work = mkdtempSync(join(tmpdir(), `thebird-${name}-vendor-`));
      try {
        for (const file of ['package.json', 'package-lock.json', 'zlib-shim.js', 'rs-process.js', 'rs-buffer.js', row.entry]) cpSync(join(pinDir, file), join(work, file));
        execFileSync(npm, ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: work, stdio: 'inherit' });
        const contents = await bundle({
          absWorkingDir: work,
          entryPoints: [row.entry],
          minify: true,
          keepNames: Boolean(row.keepNames),
          legalComments: 'none',
          sourcemap: false,
          alias: { 'node:zlib': join(work, 'zlib-shim.js') },
          plugins: row.plugin ? [row.plugin(work)] : [],
          logLevel: 'error',
        });
        const assets = Object.fromEntries((row.assets ?? []).map(({ from, name: asset, change = (bytes) => bytes }) => [asset, change(readFileSync(join(work, from)))]));
        return { files: { [row.file]: contents, ...assets }, head: { builder }, tail: { packages: lockedPackages(row.packages) } };
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    },
    verify(name, row, manifest) {
      const expected = (row.assets ?? []).map((asset) => asset.name).sort().join();
      const recorded = (manifest.assets ?? []).map((asset) => asset.name).sort().join();
      if (expected !== recorded) throw new Error(`${name}: the manifest assets (${recorded}) differ from the spec (${expected})`);
      const locked = lockedPackages(manifest.packages.map((pkg) => pkg.name));
      manifest.packages.forEach((pkg, at) => {
        if (locked[at].version !== pkg.version || locked[at].integrity !== pkg.integrity) throw new Error(`${name}: ${pkg.name} in the manifest differs from the lockfile`);
      });
    },
  },
};

export const ROWS = {
  birdman: { source: 'git', repo: 'AnEntrypoint/birdman', env: 'BIRDMAN_REPO', entry: 'client/birdman.js', file: 'client.js', key: 'client', verbatim: true },
  floosie: { source: 'git', repo: 'AnEntrypoint/floosie', env: 'FLOOSIE_REPO', entry: 'src/browser.ts', file: 'browser.js', key: 'browser' },
  'engine-deps': { source: 'npm', entry: 'deps-entry.js', file: 'deps.js', key: 'bundle', bytes: true, plugin: engineResolve, keepNames: true, packages: ['just-bash', 'readable-stream', 'pako', '@noble/hashes', 'node-inspect-extracted', 'cjs-module-lexer'] },
  sqlite: {
    source: 'npm',
    entry: 'sqlite-entry.js',
    file: 'sqlite.js',
    key: 'bundle',
    bytes: true,
    packages: ['sql.js'],
    assets: [{ from: 'node_modules/sql.js/dist/sql-wasm.wasm', name: 'sql-wasm.wasm' }],
  },
  'brotli-codec': {
    source: 'npm',
    entry: 'brotli-entry.js',
    file: 'codec.js',
    key: 'bundle',
    bytes: true,
    plugin: brotliGlue,
    packages: ['brotli-wasm'],
    assets: [{ from: 'node_modules/brotli-wasm/pkg.web/brotli_wasm_bg.wasm', name: 'brotli.wasm' }],
  },
  jq: {
    source: 'npm',
    entry: 'jq-entry.js',
    file: 'jq.js',
    key: 'bundle',
    bytes: true,
    plugin: jqGlue,
    packages: ['jq-wasm'],
    assets: [{ from: 'node_modules/jq-wasm/dist/build/jq.wasm', name: 'jq.wasm', change: roomyMemory }],
  },
};

const resolveRow = (name) => {
  const row = ROWS[name];
  if (!row) throw new Error(`unknown vendor row ${name}: one of ${Object.keys(ROWS).join(', ')}`);
  return { row, kind: KINDS[row.source], out: join(root, 'web', 'vendor', name), generator: `scripts/vendor-${name}.mjs` };
};

const describe = (name, bytes, withBytes) => ({ name, ...(withBytes ? { bytes: bytes.byteLength } : {}), sha256: sha256(bytes) });

export async function vendor(name) {
  const { row, kind, out, generator } = resolveRow(name);
  const { files, head = {}, tail = {} } = await kind.produce(name, row);
  const { [row.file]: main, ...assets } = files;
  const text = Buffer.from(main).toString('utf8');
  if (kind.forbidden?.test(text)) throw new Error(`the ${name} bundle imports a Node built-in`);
  mkdirSync(out, { recursive: true });
  for (const [file, bytes] of Object.entries(files)) writeFileSync(join(out, file), bytes);
  const recorded = Object.entries(assets).map(([file, bytes]) => describe(file, bytes, true));
  const manifest = { generator, ...head, [row.key]: describe(row.file, Buffer.from(main), row.bytes), ...(recorded.length ? { assets: recorded } : {}), ...tail };
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { out, manifest };
}

export function verify(name) {
  const { row, kind, out, generator } = resolveRow(name);
  const manifestPath = join(out, 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error(`${name}: ${manifestPath} is missing; run node ${generator}`);
  const manifest = readJson(manifestPath);
  for (const { name: file, sha256: recorded } of [manifest[row.key], ...(manifest.assets ?? [])]) {
    const digest = sha256(readFileSync(join(out, file)));
    if (digest !== recorded) throw new Error(`${name}: ${file} sha256 ${digest} does not match the manifest ${recorded}`);
  }
  kind.verify?.(name, row, manifest);
  return manifest;
}

export async function main(name, flags = process.argv) {
  const verifying = flags.includes('--verify');
  const { out, manifest } = verifying ? { manifest: verify(name) } : await vendor(name);
  const digest = manifest[ROWS[name].key].sha256.slice(0, 12);
  console.log(verifying ? `${name} vendor verified: ${digest}` : `${name} vendor written to ${out}: ${digest}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const named = process.argv[2] && !process.argv[2].startsWith('--') ? [process.argv[2]] : Object.keys(ROWS);
  for (const name of named) await main(name, process.argv.slice(2));
}

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESBUILD_VERSION, loadEsbuild } from './esbuild-pin.mjs';
import { enginePatches } from './engine-pin/engine-patches.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pinDir = join(root, 'scripts', 'engine-pin');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

export const BUNDLES = {
  almostnode: {
    entry: 'almostnode-entry.js',
    out: join(root, 'web', 'vendor', 'almostnode'),
    file: 'almostnode.js',
    packages: ['almostnode', 'just-bash', 'readable-stream'],
    generator: 'scripts/vendor-almostnode.mjs',
  },

  sqlite: {
    entry: 'sqlite-entry.js',
    out: join(root, 'web', 'vendor', 'sqlite'),
    file: 'sqlite.js',
    packages: ['sql.js'],
    generator: 'scripts/vendor-sqlite.mjs',
    assets: [{ from: 'node_modules/sql.js/dist/sql-wasm.wasm', name: 'sql-wasm.wasm' }],
  },
};

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const lockedPackage = (lock, name) => {
  const entry = lock.packages[`node_modules/${name}`];
  if (!entry) throw new Error(`${name} is not in scripts/engine-pin/package-lock.json`);
  return { name, version: entry.version, integrity: entry.integrity, license: entry.license ?? null };
};

const alias = (work) => ({
  'node:zlib': join(work, 'zlib-shim.js'),
  'almostnode-src': join(work, 'node_modules', 'almostnode', 'src'),
  'thebird-esm-transform': join(work, 'esm-to-cjs.js'),
});

const forbidden = /\bfrom\s*["']node:(?!zlib)|\brequire\(["'](?:node:)?(?:fs|child_process|net|tls|os)["']\)/;

export async function buildBundle(name) {
  const spec = BUNDLES[name];
  if (!spec) throw new Error(`unknown bundle ${name}`);
  const esbuild = await loadEsbuild();
  const work = mkdtempSync(join(tmpdir(), `thebird-${name}-vendor-`));
  try {
    for (const file of ['package.json', 'package-lock.json', 'zlib-shim.js', 'esm-to-cjs.js', 'rs-process.js', 'rs-buffer.js', spec.entry]) cpSync(join(pinDir, file), join(work, file));
    execFileSync(npm, ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: work, stdio: 'inherit' });
    mkdirSync(spec.out, { recursive: true });
    const bundle = join(spec.out, spec.file);
    await esbuild.build({
      absWorkingDir: work,
      entryPoints: [spec.entry],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      outfile: bundle,
      minify: true,
      legalComments: 'none',
      sourcemap: false,
      alias: alias(work),
      plugins: name === 'almostnode' ? [enginePatches(work)] : [],
      loader: { '.ts': 'ts' },
      logLevel: 'error',
    });
    const text = readFileSync(bundle, 'utf8');
    if (forbidden.test(text)) throw new Error(`the ${name} bundle imports a Node built-in`);
    const lock = JSON.parse(readFileSync(join(pinDir, 'package-lock.json'), 'utf8'));
    const assets = (spec.assets ?? []).map(({ from, name: assetName }) => {
      const bytes = readFileSync(join(work, from));
      writeFileSync(join(spec.out, assetName), bytes);
      return { name: assetName, bytes: bytes.byteLength, sha256: sha256(bytes) };
    });
    const manifest = {
      generator: spec.generator,
      builder: { esbuild: ESBUILD_VERSION },
      bundle: { name: spec.file, bytes: Buffer.byteLength(text), sha256: sha256(readFileSync(bundle)) },
      ...(assets.length ? { assets } : {}),
      packages: spec.packages.map((pkg) => lockedPackage(lock, pkg)),
    };
    writeFileSync(join(spec.out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    return { out: spec.out, manifest };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function verifyBundle(name) {
  const spec = BUNDLES[name];
  const manifestPath = join(spec.out, 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error(`${name}: ${manifestPath} is missing; run node ${spec.generator}`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const digest = sha256(readFileSync(join(spec.out, spec.file)));
  if (digest !== manifest.bundle.sha256) throw new Error(`${name}: ${spec.file} sha256 ${digest} does not match the manifest ${manifest.bundle.sha256}`);
  const expected = (spec.assets ?? []).map((asset) => asset.name).sort().join();
  const recorded = (manifest.assets ?? []).map((asset) => asset.name).sort().join();
  if (expected !== recorded) throw new Error(`${name}: the manifest assets (${recorded}) differ from the spec (${expected})`);
  for (const asset of manifest.assets ?? []) {
    const assetDigest = sha256(readFileSync(join(spec.out, asset.name)));
    if (assetDigest !== asset.sha256) throw new Error(`${name}: ${asset.name} sha256 ${assetDigest} does not match the manifest ${asset.sha256}`);
  }
  const lock = JSON.parse(readFileSync(join(pinDir, 'package-lock.json'), 'utf8'));
  for (const pkg of manifest.packages) {
    const locked = lockedPackage(lock, pkg.name);
    if (locked.version !== pkg.version || locked.integrity !== pkg.integrity) throw new Error(`${name}: ${pkg.name} in the manifest differs from the lockfile`);
  }
  return manifest;
}

export async function runCli(name) {
  if (process.argv.includes('--verify')) {
    const manifest = verifyBundle(name);
    console.log(`${name} vendor verified: ${manifest.bundle.sha256.slice(0, 12)}`);
    return;
  }
  const result = await buildBundle(name);
  console.log(`${name} vendor written to ${result.out}: ${result.manifest.bundle.sha256.slice(0, 12)}`);
}

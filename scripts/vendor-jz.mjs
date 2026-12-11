import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'web', 'vendor', 'jz');
const REGISTRY = 'https://registry.npmjs.org';
const PIN = {
  name: 'jz',
  version: '1.0.3',
  license: 'MIT',
  integrity: 'sha512-TCfANdKAxB8buf+XRWDjTksGMFTVEFRUSuni2kvh62JQT77SVMK6pHueHUeYWjZh4iKCM+xTXWKZphvHZk8g1A==',
};
const FILES = [
  { name: 'jz.js', from: 'package/dist/jz.js' },
  { name: 'LICENSE', from: 'package/LICENSE' },
];
const NODE_ONLY = [/^\s*import\s[^(]/m, /\brequire\(/, /from\s*["']node:/];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sha512 = (bytes) => `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
const tarballOf = ({ name, version }) => `${REGISTRY}/${name}/-/${name}-${version}.tgz`;

async function fetchPackage(dir) {
  const url = tarballOf(PIN);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const integrity = sha512(bytes);
  if (integrity !== PIN.integrity) throw new Error(`${PIN.name}@${PIN.version}: integrity ${integrity} does not match the pin ${PIN.integrity}`);
  const archive = join(dir, `${PIN.name}-${PIN.version}.tgz`);
  writeFileSync(archive, bytes);
  const target = join(dir, 'unpacked');
  mkdirSync(target, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '-C', target, ...FILES.map((file) => file.from), 'package/package.json']);
  const meta = JSON.parse(readFileSync(join(target, 'package', 'package.json'), 'utf8'));
  if (meta.name !== PIN.name || meta.version !== PIN.version) throw new Error(`the tarball holds ${meta.name}@${meta.version}, not ${PIN.name}@${PIN.version}`);
  return target;
}

const checkBrowserSafe = (text) => {
  for (const pattern of NODE_ONLY) if (pattern.test(text)) throw new Error(`jz.js matches ${pattern}: it is not a plain browser module`);
};

export async function vendorJz() {
  const work = mkdtempSync(join(tmpdir(), 'thebird-jz-vendor-'));
  try {
    const target = await fetchPackage(work);
    mkdirSync(out, { recursive: true });
    const files = FILES.map((file) => {
      const bytes = readFileSync(join(target, file.from));
      if (file.name === 'jz.js') checkBrowserSafe(bytes.toString('utf8'));
      writeFileSync(join(out, file.name), bytes);
      return { name: file.name, source: file.from.replace(/^package\//, ''), bytes: bytes.length, sha256: sha256(bytes) };
    });
    const manifest = {
      generator: 'scripts/vendor-jz.mjs',
      package: { name: PIN.name, version: PIN.version, license: PIN.license, integrity: PIN.integrity, tarball: tarballOf(PIN) },
      files,
    };
    writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    return { out, manifest };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function verifyJz() {
  const manifestPath = join(out, 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error(`${manifestPath} is missing: run node scripts/vendor-jz.mjs`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (manifest.package?.name !== PIN.name || manifest.package?.version !== PIN.version || manifest.package?.integrity !== PIN.integrity) {
    throw new Error(`manifest pins ${manifest.package?.name}@${manifest.package?.version}, the generator pins ${PIN.name}@${PIN.version}`);
  }
  for (const file of FILES) {
    const entry = manifest.files.find((candidate) => candidate.name === file.name);
    if (!entry) throw new Error(`manifest has no entry for ${file.name}`);
    const path = join(out, file.name);
    if (!existsSync(path)) throw new Error(`${path} is missing`);
    const bytes = readFileSync(path);
    if (sha256(bytes) !== entry.sha256 || bytes.length !== entry.bytes) throw new Error(`${file.name} does not match the manifest`);
    if (file.name === 'jz.js') checkBrowserSafe(bytes.toString('utf8'));
  }
  return { out, manifest };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const verify = process.argv.includes('--verify');
  const result = verify ? verifyJz() : await vendorJz();
  const bundle = result.manifest.files.find((file) => file.name === 'jz.js');
  console.log(`jz vendor ${verify ? 'verified' : 'written'} at ${result.out}: ${PIN.name}@${PIN.version} jz.js ${bundle.sha256.slice(0, 12)}`);
}

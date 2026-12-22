import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'web', 'vendor', 'birdman');
const repo = process.env.BIRDMAN_REPO ?? join(root, '..', 'birdman');
const SOURCE = 'AnEntrypoint/birdman';
const ENTRY = 'client/birdman.js';
const FILE = 'client.js';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const vendor = () => {
  if (!existsSync(join(repo, ENTRY))) throw new Error(`birdman has no ${ENTRY} at ${repo}: set BIRDMAN_REPO to a checkout of ${SOURCE} main`);
  const git = (...args) => execFileSync('git', args, { cwd: repo, maxBuffer: 1 << 26 });
  const commit = git('rev-parse', 'HEAD').toString().trim();
  const bytes = git('show', `${commit}:${ENTRY}`);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, FILE), bytes);
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify({ generator: 'scripts/vendor-birdman.mjs', source: SOURCE, commit, client: { name: FILE, sha256: sha256(bytes) } }, null, 2)}\n`);
};

const verify = () => {
  const { client } = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
  const digest = sha256(readFileSync(join(out, client.name)));
  if (digest !== client.sha256) throw new Error(`birdman: ${client.name} sha256 ${digest} does not match the manifest ${client.sha256}`);
  return digest;
};

if (!process.argv.includes('--verify')) vendor();
console.log(`birdman client verified: ${verify().slice(0, 12)}`);

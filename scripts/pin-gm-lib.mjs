import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';

const args = process.argv.slice(2);
const USAGE = 'usage: node scripts/pin-gm-lib.mjs [--check] [--sha <40-hex commit>] [--gm-lib <dir>] [--freddie <dir>] [--web-xfce <dir>]';
const VALUED = ['--sha', '--gm-lib', '--freddie', '--web-xfce'];
if (args.includes('--help') || args.includes('-h')) { console.log(USAGE); process.exit(0); }
for (let at = 0; at < args.length; at++) {
  if (VALUED.includes(args[at]) && args[at + 1] !== undefined && !args[at + 1].startsWith('--')) at++;
  else if (args[at] !== '--check') { console.error(`unknown or incomplete option '${args[at]}'\n${USAGE}`); process.exit(2); }
}
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => { const at = args.indexOf(`--${name}`); return at >= 0 ? args[at + 1] : fallback; };

const here = resolve(import.meta.dirname, '..');
const sibling = (name) => resolve(option(name, join(here, '..', name)));
const repos = { gmLib: sibling('gm-lib'), freddie: sibling('freddie'), xfce: sibling('web-xfce') };
const PIN = /AnEntrypoint\/gm-lib(?:#|\/tar\.gz\/)([0-9a-f]{40})|"commit":\s*"([0-9a-f]{40})"/g;

const git = (cwd, ...gitArgs) => execFileSync('git', gitArgs, { cwd, encoding: 'utf8' }).trim();
const filesOf = {
  thebird: ['package.json', 'package-lock.json'].map((file) => join(here, file)),
  freddie: [...git(repos.freddie, 'grep', '-l', 'gm-lib#', '--', '*package.json').split('\n').filter(Boolean), 'pnpm-lock.yaml', 'importmap.json'].map((file) => join(repos.freddie, file)),
  xfce: [join(repos.xfce, 'web/vendor/gm-events/manifest.json')],
};

const pinsIn = (file) => [...new Set([...readFileSync(file, 'utf8').matchAll(PIN)].map((match) => match[1] ?? match[2]))];
const current = () => Object.fromEntries(Object.entries(filesOf).map(([name, files]) => [name, [...new Set(files.flatMap(pinsIn))]]));

const report = () => {
  const pins = current();
  for (const [name, shas] of Object.entries(pins)) console.log(`${name.padEnd(8)} ${shas.map((sha) => sha.slice(0, 7)).join(', ') || 'no pin'}`);
  const all = new Set(Object.values(pins).flat());
  if (all.size !== 1) { console.error('pins disagree'); return null; }
  return [...all][0];
};

if (flag('check')) {
  const pinned = report();
  if (!pinned) process.exit(1);
  const head = git(repos.gmLib, 'rev-parse', 'HEAD');
  console.log(`gm-lib   ${head.slice(0, 7)} (HEAD of ${repos.gmLib})`);
  const reachable = (ref) => { try { git(repos.gmLib, 'merge-base', '--is-ancestor', pinned, ref); return true; } catch { return false; } };
  const upstream = ['origin/main', 'origin/master'].find((ref) => { try { git(repos.gmLib, 'rev-parse', '--verify', ref); return true; } catch { return false; } });
  if (upstream && !reachable(upstream)) console.warn(`warning: ${pinned.slice(0, 7)} is not on ${upstream}; a squash merge would orphan it`);
  if (pinned !== head) console.warn(`gm-lib is ${git(repos.gmLib, 'rev-list', '--count', `${pinned}..HEAD`)} commit(s) past the pin: run without --check to bump`);
  process.exit(0);
}

const sha = option('sha', git(repos.gmLib, 'rev-parse', 'HEAD'));
if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`not a full sha: ${sha}`);
git(repos.gmLib, 'cat-file', '-e', `${sha}^{commit}`);

const tarballUrl = (commit) => `https://codeload.github.com/AnEntrypoint/gm-lib/tar.gz/${commit}`;
const integrityOf = async (commit) => {
  const response = await fetch(tarballUrl(commit));
  if (!response.ok) throw new Error(`${tarballUrl(commit)} answered ${response.status}: push gm-lib to GitHub first`);
  return `sha512-${createHash('sha512').update(Buffer.from(await response.arrayBuffer())).digest('base64')}`;
};

const lock = filesOf.freddie.find((file) => file.endsWith('pnpm-lock.yaml'));
const oldIntegrity = (commit) => new RegExp(`gm-lib/tar\\.gz/${commit}[^\\n]*?\\n\\s+resolution: \\{gitHosted: true, integrity: (sha512-[A-Za-z0-9+/=]+)`).exec(readFileSync(lock, 'utf8'))?.[1];
console.log('before:');
if (report() === sha) { console.log('already pinned'); process.exit(0); }

const files = [...filesOf.thebird, ...filesOf.freddie];
for (const file of files) if (!existsSync(file)) throw new Error(`missing ${file}`);
const olds = [...new Set(files.flatMap(pinsIn))].filter((pin) => pin !== sha);
const oldDigests = olds.map(oldIntegrity).filter(Boolean);
const newDigest = await integrityOf(sha);
for (const file of files) {
  let text = readFileSync(file, 'utf8');
  for (const pin of olds) text = text.replaceAll(pin, sha);
  if (file === lock) for (const digest of oldDigests) text = text.replaceAll(digest, newDigest);
  writeFileSync(file, text);
}
execFileSync('node', [join(repos.xfce, 'scripts/vendor-gm-events.mjs')], { cwd: repos.xfce, stdio: 'inherit', env: { ...process.env, GM_LIB_REPO: repos.gmLib, GM_LIB_COMMIT: sha } });
execFileSync('node', [join(repos.xfce, 'scripts/vendor-gm-events.mjs'), '--verify'], { cwd: repos.xfce, stdio: 'inherit', env: { ...process.env, GM_LIB_REPO: repos.gmLib } });
console.log('after:');
if (!report()) process.exit(1);
console.log('next: pnpm install --frozen-lockfile in freddie, npm install in thebird, then re-vendor the Freddie host and run the tests');

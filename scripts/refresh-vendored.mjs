import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { freddieChanges } from './freddie-freshness.mjs';

const root = resolve(import.meta.dirname, '..');
const freddie = resolve(process.env.FREDDIE_REPO ?? join(root, '..', 'freddie'));
const GM_LIB = 'AnEntrypoint/gm-lib';
const PIN_FILES = ['package.json', 'package-lock.json'];
const HOST = 'web/vendor/freddie';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const read = (file) => readFileSync(join(root, file), 'utf8');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const short = (sha) => sha.slice(0, 8);

const installedGmLib = () => {
  const base = join(root, 'node_modules', 'gm-lib');
  const hash = createHash('sha256');
  for (const name of readdirSync(base, { recursive: true }).sort()) {
    const file = join(base, name);
    if (statSync(file).isFile()) hash.update(name + '\0').update(readFileSync(file));
  }
  return hash.digest('hex');
};

const refreshGmLib = () => {
  const before = PIN_FILES.map(read);
  const from = /gm-lib#([0-9a-f]{40})/.exec(before[0])?.[1];
  if (!from) throw new Error('package.json does not pin gm-lib to a commit');
  const [to] = git(root, 'ls-remote', `https://github.com/${GM_LIB}`, 'HEAD').split(/\s/);
  if (to === from) return null;
  const installed = installedGmLib();
  execFileSync(npm, ['install', '--ignore-scripts', '--no-audit', '--no-fund', `gm-lib@github:${GM_LIB}#${to}`], { cwd: root, stdio: 'inherit' });
  if (installedGmLib() !== installed) return { repo: GM_LIB, from, to };
  PIN_FILES.forEach((file, at) => writeFileSync(join(root, file), before[at]));
  console.log(`gm-lib ${short(to)} ships the same files as ${short(from)}: the pin stays`);
  return null;
};

const refreshFreddie = async (gmLibChanged) => {
  const { commit: from } = JSON.parse(read(`${HOST}/manifest.json`));
  const to = git(freddie, 'rev-parse', 'HEAD');
  const { changed } = await freddieChanges(from, to);
  if (!changed.length && !gmLibChanged) return null;
  execFileSync(process.execPath, [join(root, 'scripts', 'vendor-freddie.mjs')], { cwd: root, stdio: 'inherit', env: { ...process.env, FREDDIE_REPO: freddie } });
  return git(root, 'status', '--porcelain', '--', HOST) ? { repo: 'AnEntrypoint/freddie', from, to } : null;
};

const gmLib = refreshGmLib();
const host = await refreshFreddie(Boolean(gmLib));
const moved = [
  gmLib && { name: 'gm-lib', ...gmLib },
  host && host.from !== host.to && { name: 'Freddie', ...host },
].filter(Boolean);
const changed = Boolean(gmLib || host);
const title = 'chore(vendor): ' + (moved.length ? 'take ' + moved.map(({ name, to }) => `${name} ${short(to)}`).join(' and ') : 'rebuild the Freddie page host');
const body = [
  ...moved.map(({ name, repo, from, to }) => `- ${name}: [${short(from)}...${short(to)}](https://github.com/${repo}/compare/${from}...${to})`),
  ...(host ? [`- \`${HOST}/\` rebuilt by \`scripts/vendor-freddie.mjs\` at Freddie ${short(host.to)}`] : []),
].join('\n');
console.log(changed ? `${title}\n${body}` : 'the vendored gm-lib and Freddie copies are current');
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\ntitle=${title}\nbody<<REFRESH_BODY\n${body}\nREFRESH_BODY\n`);

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { constants, zstdCompress } from 'node:zlib';
import { build } from 'esbuild';
import { APPS } from '../desktop/craft/apps.js';

const root = join(import.meta.dirname, '..');
const WORKER = join(root, 'desktop', 'craft', 'worker.js');
const CLI = join(root, 'guest', 'craft', 'cli');
const UNUSED = /(^|\/)(\.htaccess|_headers|HOSTING\.md)$/;
const ATTEMPTS = 3;
const AGENT = { 'user-agent': 'thebird-craft-mirror' };

export const PLACES = { site: join(root, '.thebird', 'craft-web'), guest: join(root, '.thebird', 'guest', 'craft') };

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const zstd = (bytes) => promisify(zstdCompress)(bytes, { params: { [constants.ZSTD_c_compressionLevel]: 19 } });

const filesIn = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort();

export const packWeb = async (app, folder, { site }) => {
  const shipped = new Set(filesIn(folder));
  const paths = [...shipped].filter((path) => !UNUSED.test(path) && !(/\.(br|gz)$/.test(path) && shipped.has(path.slice(0, -3))));
  const page = readFileSync(join(folder, 'index.html'), 'utf8').replace(/<link rel="[^"]*icon"[^>]*>/g, '');
  const start = paths.filter((path) => path === 'index.html' || page.includes(basename(path)) || APPS[app].start?.test(path));
  const files = {};
  mkdirSync(join(site, 'store'), { recursive: true });
  await Promise.all(paths.map(async (path) => {
    const bytes = readFileSync(join(folder, path));
    const name = sha256(bytes);
    const target = join(site, 'store', name);
    if (!existsSync(target)) writeFileSync(target, await zstd(bytes));
    files[path] = [name, bytes.length, readFileSync(target).length];
  }));
  return { start, files };
};

export const packNative = async (app, version, folder, { site, guest }) => {
  mkdirSync(join(site, 'icons'), { recursive: true });
  mkdirSync(guest, { recursive: true });
  const id = `ai.storyteller.${app}`;
  const icon = (size) => join('icons', 'hicolor', size, 'apps', `${id}.png`);
  const share = execFileSync('tar', ['-C', join(folder, 'share'), '-cf', '-', join('applications', `${id}.desktop`), join('mime', 'packages', `${id}.xml`), icon('48x48')].filter((path) => !path.startsWith('mime') || existsSync(join(folder, 'share', path))));
  for (const old of readdirSync(guest)) if (old.startsWith(`${app}-`)) rmSync(join(guest, old));
  writeFileSync(join(guest, `${app}-share-${version}.tar.zst`), await zstd(share));
  if (APPS[app].cli) {
    const command = join(guest, 'bin', `${app}-cli`);
    writeFileSync(join(guest, `${app}-cli-${version}.zst`), await zstd(readFileSync(join(folder, 'bin', `${app}-cli`))));
    mkdirSync(join(guest, 'bin'), { recursive: true });
    copyFileSync(CLI, command);
    chmodSync(command, 0o755);
  }
  copyFileSync(join(folder, 'share', icon('128x128')), join(site, 'icons', `${app}.png`));
};

export const finish = async (apps, { site }) => {
  writeFileSync(join(site, 'index.json'), `${JSON.stringify(apps)}\n`);
  const used = new Set(Object.values(apps).flatMap(({ files }) => Object.values(files).map(([name]) => name)));
  for (const name of readdirSync(join(site, 'store'))) if (!used.has(name)) rmSync(join(site, 'store', name));
  await build({ entryPoints: [WORKER], outfile: join(site, 'worker.js'), bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'none' });
};

const attempt = async (label, work, left = ATTEMPTS) => {
  try {
    return await work();
  } catch (error) {
    if (left === 1) throw new Error(`${label}: ${error.cause?.message ?? error.message}`);
    await new Promise((resolve) => setTimeout(resolve, 4000 * (ATTEMPTS + 1 - left)));
    return attempt(label, work, left - 1);
  }
};

const answer = async (url, headers) => {
  const response = await fetch(url, { headers: { ...AGENT, ...headers } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
};

const latest = (app) => attempt(`the newest release of ${app}`, async () => {
  const authorization = process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
  const { tag_name: tag, assets } = await (await answer(`https://api.github.com/repos/storytold/${app}/releases/latest`, authorization)).json();
  return { version: tag.replace(/^v/, ''), assets };
});

const unpack = async ({ assets }, name, folder) => {
  const asset = assets.find((entry) => entry.name === name);
  if (!asset?.digest) throw new Error(`the release has no ${name} with a digest`);
  const bytes = await attempt(name, async () => Buffer.from(await (await answer(asset.browser_download_url)).arrayBuffer()));
  if (`sha256:${sha256(bytes)}` !== asset.digest) throw new Error(`${name} does not match its published ${asset.digest}`);
  const archive = join(folder, name);
  const into = `${archive}.d`;
  writeFileSync(archive, bytes);
  mkdirSync(into);
  execFileSync(...(name.endsWith('.zip') ? ['unzip', ['-q', archive, '-d', into]] : ['tar', ['-xzf', archive, '-C', into]]));
  return join(into, readdirSync(into)[0]);
};

const mirror = async () => {
  const index = join(PLACES.site, 'index.json');
  const before = existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : {};
  const apps = {};
  mkdirSync(PLACES.site, { recursive: true });
  for (const app of Object.keys(APPS)) {
    const release = await latest(app);
    const { version } = release;
    if (before[app]?.version === version) apps[app] = before[app];
    else {
      const folder = mkdtempSync(join(PLACES.site, 'unpack-'));
      try {
        apps[app] = { version, ...await packWeb(app, await unpack(release, `${app}-web-${version}.zip`, folder), PLACES) };
        await packNative(app, version, await unpack(release, `${app}-${version}-linux-aarch64.tar.gz`, folder), PLACES);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }
    console.log(`${app} ${version}`);
  }
  await finish(apps, PLACES);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await mirror();

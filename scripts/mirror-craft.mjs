import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, cpSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { execFileSync } from 'node:child_process';
import { brotliCompressSync, constants } from 'node:zlib';
import { CRAFT_APPS, CRAFT_ROOT, STORE_BROTLI_OVER } from './craft-apps.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at === -1 ? fallback : args[at + 1];
};
const site = resolve(args.find((arg) => !arg.startsWith('--') && arg !== option('--zips') && arg !== option('--apps')) ?? '_site');
const zipDir = resolve(option('--zips', '.thebird/craft-zips'));
const only = option('--apps', null)?.split(',') ?? CRAFT_APPS;
const asVersion = option('--as-version', null);
const CONCURRENCY = Number(option('--concurrency', 4));
const BROTLI_QUALITY = 5;
const token = process.env.GITHUB_TOKEN ?? '';

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

const attempts = async (label, work) => {
  let last = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await work();
    } catch (error) {
      last = error;
      console.error(label + ': attempt ' + attempt + ' failed: ' + (error.cause?.message ?? error.message));
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 2000 * 2 ** attempt));
    }
  }
  throw new Error(label + ': ' + (last.cause?.message ?? last.message));
};

const api = async (path) => attempts('GitHub ' + path, () => apiOnce(path));

const apiOnce = async (path) => {
  const response = await fetch('https://api.github.com/repos/' + path, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'thebird-craft-mirror', ...(token ? { authorization: 'Bearer ' + token } : {}) },
  });
  if (!response.ok) throw new Error('GitHub ' + path + ' answered HTTP ' + response.status);
  return response.json();
};

const download = (url, target) => attempts('download ' + url.split('/').pop(), () => downloadOnce(url, target));

const downloadOnce = async (url, target) => {
  const response = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'thebird-craft-mirror' } });
  if (!response.ok || !response.body) throw new Error('download ' + url + ' answered HTTP ' + response.status);
  mkdirSync(join(target, '..'), { recursive: true });
  const partial = target + '.part';
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  renameSync(partial, target);
};

const checksumFor = async (release, assetName) => {
  const sums = release.assets.find((asset) => asset.name === 'SHA256SUMS.txt');
  if (!sums) return null;
  const response = await fetch(sums.browser_download_url, { redirect: 'follow' });
  if (!response.ok) return null;
  const line = (await response.text()).split('\n').find((entry) => entry.trim().endsWith(' ' + assetName) || entry.trim().endsWith('  ' + assetName));
  return line ? line.trim().split(/\s+/)[0] : null;
};

const SERVER_ONLY = /(^|\/)\.htaccess$/;

const walk = (dir, base = dir, out = []) => {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, base, out);
    else if (SERVER_ONLY.test(name)) rmSync(path);
    else out.push({ rel: relative(base, path).split(sep).join('/'), path });
  }
  return out;
};

const mirrorOne = async (app) => {
  try {
    return await mirrorApp(app);
  } catch (error) {
    throw new Error(app + ': ' + error.message);
  }
};

const mirrorApp = async (app) => {
  const release = await api('storytold/' + app + '/releases/latest');
  const releaseVersion = release.tag_name.replace(/^v/, '');
  const version = asVersion ?? releaseVersion;
  const asset = release.assets.find((entry) => entry.name === app + '-web-' + releaseVersion + '.zip');
  if (!asset) throw new Error(app + ': release ' + release.tag_name + ' has no ' + app + '-web-' + releaseVersion + '.zip');
  for (const old of readdirSync(zipDir)) if (old.startsWith(app + '-web-') && old !== asset.name) rmSync(join(zipDir, old), { force: true });
  const zip = join(zipDir, asset.name);
  if (!existsSync(zip) || statSync(zip).size !== asset.size) await download(asset.browser_download_url, zip);
  const expected = asset.digest?.replace(/^sha256:/, '') ?? (await checksumFor(release, asset.name));
  if (expected && sha256(zip) !== expected) {
    rmSync(zip, { force: true });
    throw new Error(app + ': ' + asset.name + ' does not match its published sha256');
  }
  const extract = join(site, '.craft-tmp', app);
  rmSync(extract, { recursive: true, force: true });
  mkdirSync(extract, { recursive: true });
  execFileSync('unzip', ['-q', zip, '-d', extract]);
  const top = readdirSync(extract)[0];
  const dest = join(site, CRAFT_ROOT, app, version);
  rmSync(join(site, CRAFT_ROOT, app), { recursive: true, force: true });
  cpSync(join(extract, top), dest, { recursive: true });
  rmSync(extract, { recursive: true, force: true });

  const files = [];
  const entries = walk(dest);
  const shipped = new Set(entries.map((entry) => entry.rel));
  for (const entry of entries) {
    const bytes = readFileSync(entry.path);
    const digest = createHash('sha256').update(bytes).digest('hex');
    const item = { path: entry.rel, size: bytes.length, sha256: digest, stored: 'raw', storedPath: entry.rel };
    if (bytes.length > STORE_BROTLI_OVER) {
      const packed = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } });
      const suffix = shipped.has(entry.rel + '.br') ? '.thebird.br' : '.br';
      writeFileSync(entry.path + suffix, packed);
      rmSync(entry.path);
      item.stored = 'br';
      item.storedPath = entry.rel + suffix;
      item.storedSize = packed.length;
    }
    files.push(item);
  }
  const manifest = { app, version, tag: release.tag_name, asset: asset.name, source: release.html_url, builtAt: new Date().toISOString(), files };
  writeFileSync(join(site, CRAFT_ROOT, app, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const bytesTotal = files.reduce((sum, file) => sum + (file.storedSize ?? file.size), 0);
  return { app, version, files: files.length, bytes: bytesTotal, stored: files.filter((file) => file.stored === 'br').length };
};

const pool = async (items, limit, work) => {
  const results = [];
  const failures = [];
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const item = items[next++];
      try {
        results.push(await work(item));
        console.log('mirrored ' + JSON.stringify(results.at(-1)));
      } catch (error) {
        failures.push(String(error.message ?? error));
        console.error('failed: ' + (error.message ?? error));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return { results, failures };
};

mkdirSync(zipDir, { recursive: true });
const { results, failures } = await pool(only, CONCURRENCY, mirrorOne);
rmSync(join(site, '.craft-tmp'), { recursive: true, force: true });
if (failures.length) {
  console.error(failures.length + ' craft app(s) failed; the Pages build stops here');
  process.exit(1);
}
const index = { builtAt: new Date().toISOString(), apps: Object.fromEntries(results.sort((a, b) => a.app.localeCompare(b.app)).map((r) => [r.app, { version: r.version, manifest: CRAFT_ROOT + '/' + r.app + '/manifest.json' }])) };
writeFileSync(join(site, CRAFT_ROOT, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log('craft mirror: ' + results.length + ' apps into ' + join(site, CRAFT_ROOT));

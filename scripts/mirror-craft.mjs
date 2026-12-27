import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { constants, gunzipSync, zstdCompress } from 'node:zlib';
import { build } from 'esbuild';
import { APPS, CHUNK } from '../desktop/craft/apps.js';

const root = join(import.meta.dirname, '..');
const WORKER = join(root, 'desktop', 'craft', 'worker.js');
const CLI = join(root, 'guest', 'craft', 'cli');
const UNUSED = /(^|\/)(\.htaccess|_headers|HOSTING\.md)$/;
const FONTS = ['\0\x01\0\0\0', 'OTTO\0'];
const SHARED_FONT = 64 * 1024;
const ATTEMPTS = 3;
const AGENT = { 'user-agent': 'thebird-craft-mirror' };
const WASM = Buffer.from('\0asm\x01\0\0\0', 'latin1');
const DROPPED_SECTIONS = new Set(['name', 'producers']);
const UNPACKING_PAGE = /new Response\(\(await fetch\('\.\/([^']+)\.bin', \{integrity: '[^']*'\}\)\)\.body\.pipeThrough\(new DecompressionStream\('gzip'\)\), \{headers: \{'Content-Type': 'application\/wasm'\}\}\)/;
const UNPACKING_LOADER = /import init, \* as bindings from '[^']+';\s*const wasm = await init\(\{ module_or_path: '[^']+' \}\);/;

export const PLACES = { site: join(root, '.thebird', 'craft-web'), guest: join(root, '.thebird', 'guest', 'craft') };

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const lanes = Array(availableParallelism()).fill(Promise.resolve());
const zstd = (bytes) => {
  const packed = lanes.shift().then(() => promisify(zstdCompress)(bytes, { params: { [constants.ZSTD_c_compressionLevel]: 19, [constants.ZSTD_c_enableLongDistanceMatching]: 1, [constants.ZSTD_c_windowLog]: Math.log2(CHUNK) } }));
  lanes.push(packed);
  return packed;
};

const filesIn = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort();

const fontSize = (bytes, at) => {
  let size = 0;
  for (let entry = at + 12; entry < at + 12 + 16 * bytes.readUInt16BE(at + 4); entry += 16) {
    if (entry + 16 > bytes.length || !/^[ -~]{4}$/.test(bytes.toString('latin1', entry, entry + 4))) return 0;
    size = Math.max(size, bytes.readUInt32BE(entry + 8) + bytes.readUInt32BE(entry + 12));
  }
  return at + size > bytes.length ? 0 : size;
};

const fontsIn = function* (bytes) {
  for (const start of FONTS) for (let at = -1; (at = bytes.indexOf(start, at + 1, 'latin1')) >= 0;) if (at + 6 <= bytes.length && fontSize(bytes, at) >= SHARED_FONT) yield [at, at + fontSize(bytes, at)];
};

export const cutAtFonts = (bytes) => {
  const cuts = [0];
  for (const [from, to] of [...fontsIn(bytes)].sort(([one], [other]) => one - other)) if (from >= cuts.at(-1)) cuts.push(from, to);
  return [...cuts, bytes.length].map((to, at) => bytes.subarray(cuts[at - 1] ?? 0, to)).filter(({ length }) => length > 0);
};

const storeIn = async (folder, bytes) => {
  const name = sha256(bytes);
  const target = join(folder, name);
  if (!existsSync(target)) writeFileSync(target, await zstd(bytes));
  return name;
};

const uleb = (bytes, at) => {
  let value = 0;
  let byte;
  let shift = 0;
  do {
    byte = bytes[at++];
    value += (byte & 0x7f) * 2 ** shift;
    shift += 7;
  } while (byte & 0x80);
  return [value, at];
};

export const stripWasm = (bytes) => {
  if (!bytes.subarray(0, WASM.length).equals(WASM)) return bytes;
  const kept = [WASM];
  for (let at = WASM.length; at < bytes.length;) {
    const [size, body] = uleb(bytes, at + 1);
    const [length, name] = bytes[at] === 0 ? uleb(bytes, body) : [0, body];
    if (bytes[at] !== 0 || !DROPPED_SECTIONS.has(bytes.toString('utf8', name, name + length))) kept.push(bytes.subarray(at, body + size));
    at = body + size;
  }
  return Buffer.concat(kept);
};

const unwrap = (app, files) => {
  let page = files.get('index.html').toString();
  const changed = (what) => new Error(`${app}: its page unpacks ${what} in a new way: update scripts/mirror-craft.mjs`);
  const [packed, module] = UNPACKING_PAGE.exec(page) ?? [];
  if (packed) {
    files.set(module, gunzipSync(files.get(`${module}.bin`)));
    files.delete(`${module}.bin`);
    page = page.replace(packed, `'./${module}'`).replaceAll(`./${module}.bin`, `./${module}`);
  }
  const list = files.get('app/parts.txt');
  if (list) {
    const parts = list.toString().trim().split('\n').slice(1).map((part) => `app/${part}`);
    const program = parts[0].replace(/-[0-9a-f]+\.part-\w+$/, '');
    if (!UNPACKING_LOADER.test(page) || !files.has(`${program}.js`) || !parts.every((part) => files.has(part))) throw changed('its program');
    files.set(`${program}_bg.wasm`, gunzipSync(Buffer.concat(parts.map((part) => files.get(part)))));
    page = page.replace(UNPACKING_LOADER, `import init, * as bindings from './${program}.js';\nconst wasm = await init({ module_or_path: './${program}_bg.wasm' });`);
    for (const path of files.keys()) if (path === 'app/parts.txt' || parts.includes(path) || /^[\w-]+-web-boot-[0-9a-f]+(_bg\.wasm|\.js)$/.test(path)) files.delete(path);
  }
  if (page.includes('DecompressionStream')) throw changed('a file');
  page = page.replace(/<link [^>]*href="\.\/([^"]+)"[^>]*>/g, (link, path) => (files.has(path) ? link : '')).replace(/ integrity="[^"]*"/g, '');
  files.set('index.html', Buffer.from(page));
};

const storeParts = (folder, bytes) => Promise.all(Array.from({ length: Math.ceil(bytes.length / CHUNK) }, (_, at) => storeIn(folder, bytes.subarray(at * CHUNK, (at + 1) * CHUNK))));

export const packWeb = async (app, folder, { site }) => {
  const shipped = new Set(filesIn(folder));
  const kept = new Map([...shipped].filter((path) => !UNUSED.test(path) && !(/\.(br|gz)$/.test(path) && shipped.has(path.slice(0, -3)))).map((path) => [path, readFileSync(join(folder, path))]));
  unwrap(app, kept);
  const page = kept.get('index.html').toString().replace(/<link rel="[^"]*icon"[^>]*>/g, '');
  const start = [...kept.keys()].filter((path) => path === 'index.html' || page.includes(basename(path)));
  const files = {};
  mkdirSync(join(site, 'store'), { recursive: true });
  await Promise.all([...kept].map(async ([path, shippedBytes]) => {
    const bytes = stripWasm(shippedBytes);
    const parts = await storeParts(join(site, 'store'), bytes);
    files[path] = [sha256(bytes), bytes.length, parts.reduce((sum, part) => sum + statSync(join(site, 'store', part)).size, 0), parts];
  }));
  return { start, files };
};

const partsOf = (guest, app, version) => join(guest, `${app}-cli-${version}`);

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
    for (const made of ['bin', 'parts']) mkdirSync(join(guest, made), { recursive: true });
    const parts = await Promise.all(cutAtFonts(readFileSync(join(folder, 'bin', `${app}-cli`))).map((part) => storeIn(join(guest, 'parts'), part)));
    writeFileSync(partsOf(guest, app, version), `${parts.join('\n')}\n`);
    copyFileSync(CLI, command);
    chmodSync(command, 0o755);
  }
  copyFileSync(join(folder, 'share', icon('128x128')), join(site, 'icons', `${app}.png`));
};

const keepOnly = (folder, names) => {
  const used = new Set(names);
  for (const name of readdirSync(folder)) if (!used.has(name)) rmSync(join(folder, name));
};

export const finish = async (apps, { site, guest }) => {
  writeFileSync(join(site, 'index.json'), `${JSON.stringify(apps)}\n`);
  keepOnly(join(site, 'store'), Object.values(apps).flatMap(({ files }) => Object.values(files).flatMap(([, , , parts]) => parts)));
  keepOnly(join(guest, 'parts'), readdirSync(guest).filter((name) => name.includes('-cli-')).flatMap((name) => readFileSync(join(guest, name), 'utf8').split('\n')));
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

const current = ({ files }) => Object.values(files).every(([, size, , parts]) => parts?.length === Math.ceil(size / CHUNK));

const mirror = async () => {
  const index = join(PLACES.site, 'index.json');
  const before = existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : {};
  mkdirSync(PLACES.site, { recursive: true });
  const apps = Object.fromEntries(await Promise.all(Object.keys(APPS).map(async (app) => {
    const release = await latest(app);
    const { version } = release;
    if (before[app]?.version === version && current(before[app]) && (!APPS[app].cli || existsSync(partsOf(PLACES.guest, app, version)))) return [app, before[app]];
    const folder = mkdtempSync(join(tmpdir(), 'thebird-craft-'));
    try {
      const web = await packWeb(app, await unpack(release, `${app}-web-${version}.zip`, folder), PLACES);
      await packNative(app, version, await unpack(release, `${app}-${version}-linux-aarch64.tar.gz`, folder), PLACES);
      console.log(`${app} ${version}`);
      return [app, { version, ...web }];
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  })));
  await finish(apps, PLACES);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await mirror();

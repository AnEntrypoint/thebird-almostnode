import init, { decompress } from './vendor/brotli/brotli_dec_wasm.js';
import { serveThebird } from './thebird-sw-routes.js';

const MANIFEST = 'thebird-package.json';
const CACHE_PREFIX = 'thebird-site-';
const MIME = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  wasm: 'application/wasm',
  svg: 'image/svg+xml',
  png: 'image/png',
  webmanifest: 'application/manifest+json',
  txt: 'text/plain; charset=utf-8',
};
const NOT_PACKED = new Set([MANIFEST, 'thebird-package.tar.br']);
const MANIFEST_ATTEMPTS = 3;
const PRECACHE = 'thebird-site-precache';
const DECODER = 'web/vendor/brotli/brotli_dec_wasm_bg.wasm';
const PRECACHED = [DECODER, 'web/vendor/brotli/brotli_dec_wasm.js'];
const PACKAGE_WAIT_MS = 3000;

let loaded = null;
const digest = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
const scoped = (path) => new URL(path, self.registration.scope).href;

function untar(tar, count) {
  const files = new Map();
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const field = (start, end) => new TextDecoder().decode(header.subarray(start, end)).replace(/\0.*$/s, '');
    const prefix = field(345, 500);
    const name = prefix ? `${prefix}/${field(0, 100)}` : field(0, 100);
    const size = parseInt(new TextDecoder().decode(header.subarray(124, 136)).replace(/[\0 ]/g, ''), 8);
    const body = tar.subarray(offset + 512, offset + 512 + size);
    files.set(name, body);
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  if (files.size !== count) throw new Error(`package holds ${files.size} files, the manifest says ${count}`);
  return files;
}

async function fetchManifest() {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(scoped(MANIFEST), { cache: 'no-cache' }).catch(() => null);
    if (response?.ok) return response.json();
    if (response?.status === 404) return null;
    if (attempt === MANIFEST_ATTEMPTS) throw new Error(`manifest ${response ? `HTTP ${response.status}` : 'network error'}`);
    await new Promise((ok) => setTimeout(ok, 250 * 2 ** (attempt - 1)));
  }
}

const after = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));

async function keptManifest() {
  const kept = await (await caches.open(PRECACHE)).match(scoped(MANIFEST));
  return kept ? kept.json() : null;
}

function currentManifest(kept) {
  const fresh = fetchManifest();
  return kept ? Promise.race([fresh.catch(() => kept), after(PACKAGE_WAIT_MS, kept)]) : fresh;
}

let served = null;

async function openPackage(manifest) {
  const packageUrl = scoped(manifest.package.split('/').pop());
  const cacheName = `${CACHE_PREFIX}${manifest.packageSha256}`;
  const cache = await caches.open(cacheName);
  const stored = await cache.match(packageUrl);
  const response = stored ?? await fetch(packageUrl, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`package HTTP ${response.status}`);
  const packed = new Uint8Array(await response.clone().arrayBuffer());
  if (await digest(packed) !== manifest.packageSha256) {
    await cache.delete(packageUrl);
    throw new Error('package sha256 does not match the manifest');
  }
  const decoder = await (await caches.open(PRECACHE)).match(scoped(DECODER));
  await init(decoder && { module_or_path: decoder });
  const tar = decompress(packed);
  if (await digest(tar) !== manifest.tarSha256) throw new Error('package tar sha256 does not match the manifest');
  const files = untar(tar, manifest.fileCount);
  if (!stored) await cache.put(packageUrl, response);
  await (await caches.open(PRECACHE)).put(scoped(MANIFEST), Response.json(manifest));
  for (const name of await caches.keys()) {
    if (name.startsWith(CACHE_PREFIX) && name !== cacheName && name !== PRECACHE) await caches.delete(name);
  }
  served = manifest.packageSha256;
  return files;
}

async function loadPackage() {
  const kept = await keptManifest();
  const manifest = await currentManifest(kept);
  if (!manifest) return null;
  try {
    return await openPackage(manifest);
  } catch (error) {
    if (!kept || kept.packageSha256 === manifest.packageSha256) throw error;
    return openPackage(kept);
  }
}

let readyFiles = null;
let updating = null;

async function update() {
  const manifest = await fetchManifest();
  if (!manifest || manifest.packageSha256 === served) return;
  const files = await openPackage(manifest);
  readyFiles = files;
  loaded = Promise.resolve(files);
}

function newerPackage(event) {
  if (!readyFiles) return null;
  updating ??= update().catch((error) => console.warn(`thebird: the site was not updated: ${error.message}`)).finally(() => {
    updating = null;
  });
  event.waitUntil(updating);
  return Promise.race([updating, after(PACKAGE_WAIT_MS)]);
}

const packageFiles = () => {
  loaded ??= loadPackage().then((files) => {
    readyFiles = files;
    return files;
  }).catch((error) => {
    loaded = null;
    throw error;
  });
  return loaded;
};

const PACKAGE_DELAY_MS = 20000;
let packageScheduled = false;

const packageWhileLoading = () => {
  if (!loaded) return null;
  return Promise.race([
    loaded.catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), PACKAGE_WAIT_MS)),
  ]);
};

const filesWhenReady = () => {
  if (!readyFiles && !packageScheduled) {
    packageScheduled = true;
    setTimeout(() => packageFiles().catch(() => {}), PACKAGE_DELAY_MS);
  }
  return readyFiles;
};

const isolated = (response) => {
  const headers = new Headers(response.headers);
  headers.set('cross-origin-opener-policy', 'same-origin');
  headers.set('cross-origin-embedder-policy', 'credentialless');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

const mimeFor = (path) => MIME[path.split('.').pop()] ?? 'application/octet-stream';

const precache = async () => {
  const cache = await caches.open(PRECACHE);
  await Promise.all(PRECACHED.map(async (path) => {
    const response = await fetch(scoped(path), { cache: 'no-cache' }).catch(() => null);
    if (response?.ok) await cache.put(scoped(path), response.clone());
  }));
};

const precachedResponse = async (request) => {
  if (!PRECACHED.some((path) => request.url === scoped(path))) return null;
  const cache = await caches.open(PRECACHE);
  return cache.match(request.url);
};

self.addEventListener('install', (event) => event.waitUntil(precache().catch(() => {}).then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => {
  packageFiles().catch(() => {});
  event.waitUntil(self.clients.claim());
});
const CRAFT_CACHE = 'thebird-craft-v1';
const SNIPPET_BELOW_ROOT = /^(.*\/craft-live\/[^/]+\/[^/]+\/)(?:.+\/)(snippets\/.+)$/;
const craftLive = async (request) => {
  const cache = await caches.open(CRAFT_CACHE);
  const url = new URL(request.url);
  url.search = '';
  const atRoot = SNIPPET_BELOW_ROOT.exec(url.href);
  const hit = (await cache.match(url.href)) ?? (atRoot ? await cache.match(atRoot[1] + atRoot[2]) : undefined);
  return isolated(hit ?? new Response('not mirrored: ' + new URL(request.url).pathname, { status: 404 }));
};

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope).pathname;
  if (url.origin !== self.location.origin || !url.pathname.startsWith(scope)) return;
  const path = url.pathname.slice(scope.length);
  if (path.startsWith('__thebird/craft/native/') || path === '__thebird/desktop') return;
  if (path === '__thebird' || path.startsWith('__thebird/')) {
    event.respondWith(serveThebird(event.request, path.slice('__thebird/'.length), scope === '/').then(isolated));
    return;
  }
  if (path.startsWith('craft-live/')) {
    event.respondWith(craftLive(event.request));
    return;
  }
  if (event.request.method !== 'GET') return;
  const file = path || 'index.html';
  if (NOT_PACKED.has(file)) return;
  event.respondWith((async () => {
    if (event.request.mode === 'navigate') await newerPackage(event);
    const precached = await precachedResponse(event.request);
    if (precached) return isolated(precached);
    let files = readyFiles ?? await packageWhileLoading();
    if (!files) {
      files = await packageFiles().catch(() => null);
      if (!files) files = await packageWhileLoading();
    }
    if (!files) return isolated(await fetch(event.request, { cache: 'no-cache' }));
    const body = files.get(file);
    if (!body) return isolated(await fetch(event.request));
    return new Response(body, { headers: {
      'content-type': mimeFor(file),
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-embedder-policy': 'credentialless',
    } });
  })());
});

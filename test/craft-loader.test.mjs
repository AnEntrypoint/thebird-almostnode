import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { createCraftLoader } from '../web/craft-loader.js';

const BASE = 'http://site.test/thebird/';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

const build = (app, version, { corrupt = false } = {}) => {
  const raw = Buffer.from('<h1>' + app + ' ' + version + '</h1>');
  const big = Buffer.from('x'.repeat(4000) + version);
  const packed = brotliCompressSync(big);
  const files = {
    'index.html': raw,
    'app.wasm': packed,
  };
  const manifest = {
    app, version, tag: 'v' + version,
    files: [
      { path: 'index.html', size: raw.length, sha256: sha(raw), stored: 'raw', storedPath: 'index.html' },
      { path: 'app.wasm', size: big.length, sha256: sha(corrupt ? Buffer.from('tampered') : big), stored: 'br', storedPath: 'app.wasm.br', storedSize: packed.length },
    ],
  };
  const stored = { ['craft/' + app + '/' + version + '/index.html']: raw, ['craft/' + app + '/' + version + '/app.wasm.br']: packed };
  return { manifest, stored };
};

const site = () => {
  const served = new Map();
  const requests = [];
  const put = (app, version, options) => {
    const { manifest, stored } = build(app, version, options);
    served.set(BASE + 'craft/' + app + '/manifest.json', Buffer.from(JSON.stringify(manifest)));
    for (const [path, bytes] of Object.entries(stored)) served.set(BASE + path, bytes);
  };
  const fetchFn = async (url) => {
    requests.push(url);
    const body = served.get(url);
    if (!body) return new Response('missing', { status: 404 });
    return new Response(body, { status: 200 });
  };
  return { put, fetchFn, requests };
};

const memoryCache = () => {
  const entries = new Map();
  return {
    entries,
    async open() {
      return {
        async put(url, response) { entries.set(url, Buffer.from(await response.arrayBuffer())); },
        async keys() { return [...entries.keys()].map((url) => ({ url })); },
        async delete(request) { return entries.delete(request.url); },
        async match(url) { return entries.has(url) ? new Response(entries.get(url)) : undefined; },
      };
    },
  };
};

const loaderFor = (site, cache, storage = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } }, events = { emit() {} }) => createCraftLoader({
  events,
  base: BASE,
  fetchFn: site.fetchFn,
  openCache: () => cache.open(),
  storage,
  decode: async (bytes) => brotliDecompressSync(bytes),
  now: () => '2026-12-12T00:00:00.000Z',
});

test('first use downloads, verifies and activates the latest build', async () => {
  const s = site(); s.put('wordcraft', '1.0.0');
  const cache = memoryCache();
  const loader = loaderFor(s, cache);
  const status = await loader.load('wordcraft');
  assert.equal(status.phase, 'ready');
  assert.equal(status.active, '1.0.0');
  assert.ok(status.steps.some((x) => x.step === 'download'));
  assert.ok(status.steps.some((x) => x.step === 'verify'));
  assert.ok(status.steps.some((x) => x.step === 'cached'));
  const open = await loader.open('wordcraft');
  assert.equal(open.url, BASE + 'craft-live/wordcraft/1.0.0/index.html');
  assert.equal((await (await cache.open()).match(BASE + 'craft-live/wordcraft/1.0.0/index.html')).status, 200);
});

test('a cached build is reused without downloading its files again', async () => {
  const s = site(); s.put('wordcraft', '1.0.0');
  const cache = memoryCache();
  const loader = loaderFor(s, cache);
  await loader.load('wordcraft');
  const before = s.requests.length;
  const status = await loader.load('wordcraft');
  const newRequests = s.requests.slice(before);
  assert.deepEqual(newRequests, [BASE + 'craft/wordcraft/manifest.json']);
  assert.ok(status.steps.some((x) => x.step === 'cache-hit'));
});

test('a newer build is cached, verified and offered; the old one keeps running until switch', async () => {
  const s = site(); s.put('wordcraft', '1.0.0');
  const cache = memoryCache();
  const storage = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  const loader = loaderFor(s, cache, storage);
  await loader.load('wordcraft');
  s.put('wordcraft', '1.1.0');
  const status = await loader.load('wordcraft');
  assert.equal(status.active, '1.0.0');
  assert.equal(status.pending, '1.1.0');
  assert.ok(status.steps.some((x) => x.step === 'switch-offered'));
  assert.ok(cache.entries.has(BASE + 'craft-live/wordcraft/1.1.0/index.html'));
  const switched = await loader.switch('wordcraft');
  assert.equal(switched.active, '1.1.0');
  assert.equal(switched.pending, null);
  assert.equal(cache.entries.has(BASE + 'craft-live/wordcraft/1.0.0/index.html'), false, 'old build removed after the switch');
});

test('a build that fails its checksum never replaces the running one', async () => {
  const s = site(); s.put('wordcraft', '1.0.0');
  const cache = memoryCache();
  const loader = loaderFor(s, cache);
  await loader.load('wordcraft');
  s.put('wordcraft', '2.0.0', { corrupt: true });
  const status = await loader.load('wordcraft');
  assert.equal(status.phase, 'failed');
  assert.match(status.error, /sha256 does not match/);
  assert.equal(status.active, '1.0.0');
  assert.equal(status.pending, null);
  assert.ok(status.steps.some((x) => x.step === 'failed'));
});

test('a missing app reports the HTTP status and changes nothing', async () => {
  const s = site();
  const loader = loaderFor(s, memoryCache());
  const status = await loader.load('nosuchapp');
  assert.equal(status.phase, 'failed');
  assert.match(status.error, /HTTP 404/);
  assert.equal(status.active, null);
});
const stallingSite = (s, { stallAt = 10, holdBig = null } = {}) => {
  const ranges = [];
  let stalled = false;
  const fetchFn = async (url, init = {}) => {
    if (!url.endsWith('.br')) return s.fetchFn(url);
    if (holdBig) await holdBig;
    const whole = Buffer.from(await (await s.fetchFn(url)).arrayBuffer());
    const range = init.headers?.range;
    ranges.push(range ?? null);
    if (range) {
      const from = Number(/bytes=(\d+)-/.exec(range)[1]);
      return new Response(whole.subarray(from), { status: 206, headers: { 'content-length': String(whole.length - from) } });
    }
    if (stalled) return new Response(whole, { status: 200, headers: { 'content-length': String(whole.length) } });
    stalled = true;
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(whole.subarray(0, stallAt)));
        init.signal?.addEventListener('abort', () => controller.error(init.signal.reason));
      },
    });
    return new Response(body, { status: 200, headers: { 'content-length': String(whole.length) } });
  };
  return { fetchFn, ranges };
};

test('a stalled file is resumed with a Range request and still verifies', async () => {
  const s = site(); s.put('wordcraft', '1.0.0');
  const stall = stallingSite(s);
  const loader = createCraftLoader({ base: BASE, fetchFn: stall.fetchFn, openCache: () => memoryCache().open(), storage: null, decode: async (bytes) => brotliDecompressSync(bytes), stallMs: 40 });
  const status = await loader.load('wordcraft');
  assert.equal(status.phase, 'ready', status.error);
  assert.deepEqual(stall.ranges, [null, 'bytes=10-']);
  const retry = status.steps.find((x) => x.step === 'retry');
  assert.match(retry.detail, /no bytes for .* at 10\/\d+ bytes; resuming with Range/);
});

test('open through the tool answers at once while the build downloads, and wait follows it', async () => {
  const s = site(); s.put('wordcraft', '1.0.0');
  let release;
  const stall = stallingSite(s, { holdBig: new Promise((done) => (release = done)) });
  const loader = createCraftLoader({ base: BASE, fetchFn: stall.fetchFn, openCache: () => memoryCache().open(), storage: null, decode: async (bytes) => brotliDecompressSync(bytes), stallMs: 40 });
  const tool = loader.tool();
  const opened = JSON.parse(await tool.execute({ action: 'open', app: 'wordcraft' }));
  assert.equal(opened.phase, 'loading');
  assert.equal(opened.active, null);
  assert.match(opened.next, /wait/);
  const early = JSON.parse(await tool.execute({ action: 'wait', app: 'wordcraft', seconds: 0.05 }));
  assert.equal(early.phase, 'loading');
  release();
  const done = JSON.parse(await tool.execute({ action: 'wait', app: 'wordcraft', seconds: 10 }));
  assert.equal(done.phase, 'ready');
  assert.equal(done.active, '1.0.0');
});
test('a file the host sends gzip-encoded is not resumed with a Range it cannot honour, and a 416 restarts the file', async () => {
  const s = site(); s.put('pdfcraft', '1.0.0');
  const ranges = [];
  let calls = 0;
  const fetchFn = async (url, init = {}) => {
    if (!url.endsWith('.br')) return s.fetchFn(url);
    const whole = Buffer.from(await (await s.fetchFn(url)).arrayBuffer());
    ranges.push(init.headers?.range ?? null);
    calls++;
    if (init.headers?.range) return new Response('', { status: 416 });
    const headers = { 'content-encoding': 'gzip', 'content-length': String(whole.length + 2773) };
    if (calls > 1) return new Response(whole, { status: 200, headers });
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(whole.subarray(0, 10)));
        init.signal?.addEventListener('abort', () => controller.error(init.signal.reason));
      },
    });
    return new Response(body, { status: 200, headers });
  };
  const loader = createCraftLoader({ base: BASE, fetchFn, openCache: () => memoryCache().open(), storage: null, decode: async (bytes) => brotliDecompressSync(bytes), stallMs: 40 });
  const status = await loader.load('pdfcraft');
  assert.equal(status.phase, 'ready', status.error);
  assert.deepEqual(ranges, [null, null]);
  assert.match(status.steps.find((x) => x.step === 'retry').detail, /starts again/);
  const ranged = createCraftLoader({ base: BASE, fetchFn: async (url, init = {}) => {
    if (!url.endsWith('.br')) return s.fetchFn(url);
    if (init.headers?.range) return new Response('', { status: 416 });
    const whole = Buffer.from(await (await s.fetchFn(url)).arrayBuffer());
    return new Response(whole, { status: 200, headers: { 'content-length': String(whole.length + 1) } });
  }, openCache: () => memoryCache().open(), storage: null, decode: async (bytes) => brotliDecompressSync(bytes), stallMs: 40 });
  assert.equal((await ranged.load('pdfcraft')).phase, 'ready');
});

test('loading builds opens no panel: only open announces itself to onOpen listeners', async () => {
  const s = site(); s.put('wordcraft', '1.0.0');
  const loader = loaderFor(s, memoryCache());
  const opened = [];
  const off = loader.onOpen((app) => opened.push(app));
  await loader.load('wordcraft');
  loader.status('wordcraft');
  assert.deepEqual(opened, []);
  await loader.open('wordcraft');
  assert.deepEqual(opened, ['wordcraft']);
  off();
  await loader.open('wordcraft');
  assert.deepEqual(opened, ['wordcraft']);
});

test('a loaded app, a newer build waiting and a failed load fire craft events with the app as the value', async () => {
  const s = site(); s.put('wordcraft', '1.0.0');
  const fired = [];
  const loader = loaderFor(s, memoryCache(), undefined, { emit: (...event) => fired.push(event) });
  await loader.load('wordcraft');
  s.put('wordcraft', '1.1.0');
  await loader.load('wordcraft');
  await loader.load('nosuchapp');
  assert.deepEqual(fired.map(([source, type, value]) => [source, type, value]), [
    ['craft', 'loaded', 'wordcraft'],
    ['craft', 'newer-build', 'wordcraft'],
    ['craft', 'loaded', 'wordcraft'],
    ['craft', 'failed', 'nosuchapp'],
  ]);
  assert.deepEqual(fired[0][3], { version: '1.0.0' });
  assert.deepEqual(fired[1][3].version, '1.1.0');
  assert.match(fired[3][3].detail, /HTTP 404/);
});

test('native-tools on a site with no native host says that is expected, and names the status', async () => {
  const s = site();
  const loader = createCraftLoader({ base: BASE, fetchFn: async (url) => (url.includes('__thebird/craft/native/') ? new Response('', { status: 404 }) : s.fetchFn(url)), openCache: () => memoryCache().open(), storage: null });
  const answer = JSON.parse(await loader.tool().execute({ action: 'native-tools', app: 'gridcraft' }));
  assert.match(answer.error, /not served by a thebird node host/);
  assert.match(answer.error, /expected on a static site/);
  assert.match(answer.error, /HTTP 404/);
});

test('open asks the control to recover a dead frame, and wait reports ready only from the control', async () => {
  const s = site(); s.put('wordcraft', '1.0.0');
  const loader = loaderFor(s, memoryCache());
  const mounts = [];
  const control = {
    mount: async (app, url, options) => (mounts.push([app, url, options]), { url, ready: false, replaced: 'gridcraft' }),
    ready: async () => ({ ready: false, error: 'wordcraft is loaded but its command channel does not answer yet' }),
  };
  const tool = loader.tool(control);
  await loader.load('wordcraft');
  const opened = JSON.parse(await tool.execute({ action: 'open', app: 'wordcraft' }));
  assert.deepEqual(mounts, [['wordcraft', BASE + 'craft-live/wordcraft/1.0.0/index.html', { recover: true }]]);
  assert.equal(opened.control.replaced, 'gridcraft');
  const waited = JSON.parse(await tool.execute({ action: 'wait', app: 'wordcraft', seconds: 1 }));
  assert.equal(waited.control.ready, false);
  assert.match(waited.control.error, /does not answer/);
  assert.equal(mounts.length, 2);
  assert.equal(mounts[1][2], undefined);
});

const memoryStorage = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } });

test('a build the browser dropped from its cache is downloaded again, not reported as cached', async () => {
  const s = site(); s.put('gridcraft', '1.0.0');
  const cache = memoryCache();
  const storage = memoryStorage();
  await loaderFor(s, cache, storage).load('gridcraft');
  cache.entries.clear();
  const loader = loaderFor(s, cache, storage);
  const opened = await loader.open('gridcraft');
  assert.equal(opened.url, BASE + 'craft-live/gridcraft/1.0.0/index.html');
  assert.ok(cache.entries.has(opened.url));
  assert.ok(cache.entries.has(BASE + 'craft-live/gridcraft/1.0.0/app.wasm'));
  assert.ok(!loader.status('gridcraft').steps.some((x) => x.step === 'cache-hit'));
});

test('a running build that is gone gives way to the latest one', async () => {
  const s = site(); s.put('gridcraft', '1.0.0');
  const cache = memoryCache();
  const storage = memoryStorage();
  await loaderFor(s, cache, storage).load('gridcraft');
  s.put('gridcraft', '1.1.0');
  cache.entries.clear();
  const opened = await loaderFor(s, cache, storage).open('gridcraft');
  assert.equal(opened.version, '1.1.0');
  assert.equal(opened.switchOffered, null);
  assert.ok(cache.entries.has(opened.url));
});

test('a file missing from a cached build is fetched alone', async () => {
  const s = site(); s.put('gridcraft', '1.0.0');
  const cache = memoryCache();
  const loader = loaderFor(s, cache);
  await loader.load('gridcraft');
  cache.entries.delete(BASE + 'craft-live/gridcraft/1.0.0/app.wasm');
  const before = s.requests.length;
  await loader.load('gridcraft');
  assert.deepEqual(s.requests.slice(before), [BASE + 'craft/gridcraft/manifest.json', BASE + 'craft/gridcraft/1.0.0/app.wasm.br']);
  assert.ok(cache.entries.has(BASE + 'craft-live/gridcraft/1.0.0/app.wasm'));
});

test('the tool does not mount a build the cache no longer holds', async () => {
  const s = site(); s.put('gridcraft', '1.0.0');
  const cache = memoryCache();
  const loader = loaderFor(s, cache);
  await loader.load('gridcraft');
  cache.entries.clear();
  const mounts = [];
  const tool = loader.tool({ mount: async (app, url) => (mounts.push(cache.entries.has(url)), { url }), ready: async () => ({ ready: true }) });
  await tool.execute({ action: 'open', app: 'gridcraft' });
  const waited = JSON.parse(await tool.execute({ action: 'wait', app: 'gridcraft', seconds: 10 }));
  assert.equal(waited.control.ready, true);
  assert.ok(mounts.length);
  assert.ok(mounts.every(Boolean), 'mounted a url that is not cached');
});

test('two pages sharing one record keep each other’s apps', async () => {
  const s = site(); s.put('gridcraft', '1.0.0'); s.put('wordcraft', '1.0.0');
  const cache = memoryCache();
  const storage = memoryStorage();
  const first = loaderFor(s, cache, storage);
  const second = loaderFor(s, cache, storage);
  await first.load('gridcraft');
  await second.load('wordcraft');
  assert.deepEqual(Object.keys(JSON.parse(storage.data['thebird.craft'])).sort(), ['gridcraft', 'wordcraft']);
});

test('downloading a build asks the browser to keep the storage, reusing one does not', async () => {
  const s = site(); s.put('gridcraft', '1.0.0');
  const cache = memoryCache();
  let asked = 0;
  const loader = createCraftLoader({ base: BASE, fetchFn: s.fetchFn, openCache: () => cache.open(), storage: memoryStorage(), decode: async (bytes) => brotliDecompressSync(bytes), keep: () => (asked += 1) });
  await loader.load('gridcraft');
  await loader.load('gridcraft');
  assert.equal(asked, 1);
});

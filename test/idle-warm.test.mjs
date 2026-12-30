import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeCaches } from './support/fake-caches.mjs';

globalThis.self ??= globalThis;
const { cachedAssets, keepFirstStart, unpacked } = await import('../web/opencode/assets.js');
const { mayFetchAhead, opencodeAhead, warmInBackground } = await import('../web/idle-warm.js');

const BASE = 'https://site.test/web/vendor/opencode/';

const host = () => {
  const state = { online: true, version: 'one', asked: [] };
  state.network = async (input) => {
    const url = input?.url ?? String(input);
    if (!state.online) throw new TypeError('offline');
    state.asked.push(url.slice(BASE.length));
    if (url === `${BASE}files.json`) return Response.json({ version: state.version, first: ['worker.gzip', 'tui.gzip'] });
    return new Response(`${url.slice(BASE.length)} ${state.version}`);
  };
  return state;
};

test('opencode files are kept for the next start, offline too, and replaced by a new build', async () => {
  globalThis.caches = fakeCaches();
  const server = host();
  assert.equal(await keepFirstStart(BASE, server.network), true);
  assert.deepEqual(server.asked, ['files.json', 'worker.gzip', 'tui.gzip']);
  assert.deepEqual(await caches.keys(), ['thebird-opencode-list', 'thebird-opencode-one']);

  server.online = false;
  const later = await import('../web/opencode/assets.js?later');
  const read = later.cachedAssets((...args) => server.network(...args));
  assert.equal(await (await read(`${BASE}worker.gzip`)).text(), 'worker.gzip one');
  await assert.rejects(read(`${BASE}grammars/python.scm`), /offline/);

  server.online = true;
  server.version = 'two';
  server.asked.length = 0;
  const next = await import('../web/opencode/assets.js?next');
  assert.equal(await next.keepFirstStart(BASE, server.network), true);
  assert.deepEqual(server.asked, ['files.json', 'worker.gzip', 'tui.gzip']);
  assert.deepEqual(await caches.keys(), ['thebird-opencode-list', 'thebird-opencode-two']);
});

test('the page fetches ahead from the folder beside its own scripts, wherever its address is', async (t) => {
  globalThis.caches = fakeCaches();
  const real = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = real;
  });
  const asked = [];
  globalThis.fetch = async (input) => {
    asked.push(String(input));
    return new Response('gone', { status: 404 });
  };
  assert.equal(await opencodeAhead(), false);
  assert.deepEqual(asked, [new URL('../web/vendor/opencode/files.json', import.meta.url).href]);
});

test('a fetch that is not an opencode file goes to the network untouched', async () => {
  globalThis.caches = fakeCaches();
  const seen = [];
  const read = cachedAssets(async (input) => {
    seen.push(String(input));
    return new Response('ok');
  });
  await read('https://api.example.com/v1/chat');
  await read(`${BASE}worker.gzip`, { method: 'HEAD' });
  assert.equal((await caches.keys()).length, 0);
  assert.deepEqual(seen, ['https://api.example.com/v1/chat', `${BASE}worker.gzip`]);
});

test('nothing is fetched ahead on a data-saving, metered or slow connection', async () => {
  assert.equal(mayFetchAhead({ onLine: true }), true);
  assert.equal(mayFetchAhead({ onLine: true, connection: { effectiveType: '4g', type: 'wifi' } }), true);
  for (const connection of [{ saveData: true }, { type: 'cellular' }, { effectiveType: '3g' }, { effectiveType: 'slow-2g' }]) assert.equal(mayFetchAhead({ onLine: true, connection }), false, JSON.stringify(connection));
  assert.equal(mayFetchAhead({ onLine: false }), false);

  const ran = [];
  let allowed = true;
  const done = await warmInBackground([
    ['first', async () => ran.push('first')],
    ['broken', async () => {
      throw new Error('no network');
    }],
    ['second', async () => {
      ran.push('second');
      allowed = false;
    }],
    ['third', async () => ran.push('third')],
  ], { idle: async () => {}, allowed: () => allowed });
  assert.deepEqual(ran, ['first', 'second']);
  assert.deepEqual(done.map(([name]) => name), ['first', 'second']);
});

test('a file opencode cannot load is named, with what to check', async () => {
  const offline = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(unpacked(`${BASE}worker.gzip`, offline), /could not load .*worker\.gzip \(Failed to fetch\)\. Check the connection and the free disk space/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { fakeCaches } from './support/fake-caches.mjs';

const SCOPE = 'https://site.test/thebird/';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

const tar = (files) => Buffer.concat([...Object.entries(files).flatMap(([name, text]) => {
  const body = Buffer.from(text);
  const header = Buffer.alloc(512);
  header.write(name, 0);
  header.write(body.length.toString(8).padStart(11, '0'), 124);
  return [header, body, Buffer.alloc((512 - (body.length % 512)) % 512)];
}), Buffer.alloc(1024)]);

const site = (version) => {
  const archive = tar({ 'index.html': `page ${version}`, 'web/a.js': `script ${version}` });
  const packed = brotliCompressSync(archive);
  return { manifest: { package: 'thebird-package.tar.br', packageSha256: sha(packed), tarSha256: sha(archive), fileCount: 2 }, packed };
};

test('the service worker serves the site with the network gone and picks up a new build', async () => {
  let deployed = site(1);
  let online = true;
  let brokenPackage = false;
  globalThis.caches = fakeCaches();
  globalThis.fetch = async (input) => {
    const url = input?.url ?? String(input);
    if (!online) throw new TypeError('offline');
    const path = url.slice(SCOPE.length).split('?')[0];
    if (path === 'thebird-package.json') return Response.json(deployed.manifest);
    if (path === 'thebird-package.tar.br') {
      if (brokenPackage) throw new TypeError('connection reset');
      return new Response(deployed.packed);
    }
    if (path.startsWith('web/vendor/brotli/')) return new Response(readFileSync(new URL(`../${path}`, import.meta.url)), { headers: { 'content-type': path.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' } });
    return new Response('not found', { status: 404 });
  };

  const boot = async (instance) => {
    const listeners = {};
    globalThis.self = { registration: { scope: SCOPE }, location: { origin: new URL(SCOPE).origin }, addEventListener: (type, listener) => (listeners[type] = listener), skipWaiting: async () => {}, clients: { claim: async () => {} } };
    await import(`../web/package-sw.js?instance=${instance}`);
    const fire = async (type, event = {}) => {
      const waits = [];
      let response;
      listeners[type]({ ...event, waitUntil: (work) => waits.push(work), respondWith: (work) => (response = work) });
      const answered = await response;
      await Promise.all(waits);
      return answered;
    };
    return { fire, visit: () => fire('fetch', { request: { url: SCOPE, method: 'GET', mode: 'navigate' } }) };
  };
  const caught = async (worker) => {
    const response = await worker.visit();
    return { text: await response.text(), embedder: response.headers.get('cross-origin-embedder-policy'), opener: response.headers.get('cross-origin-opener-policy') };
  };

  const first = await boot(1);
  await first.fire('install');
  await first.fire('activate');
  assert.deepEqual(await caught(first), { text: 'page 1', embedder: 'credentialless', opener: 'same-origin' });

  online = false;
  assert.equal((await caught(await boot(2))).text, 'page 1', 'a restarted worker with no network');

  online = true;
  deployed = site(2);
  assert.equal((await caught(first)).text, 'page 2', 'the next visit after a deploy');
  const kept = await caches.keys();
  assert.ok(kept.includes('thebird-site-precache'));
  assert.deepEqual(kept.filter((name) => name !== 'thebird-site-precache'), [`thebird-site-${deployed.manifest.packageSha256}`]);

  brokenPackage = true;
  deployed = site(3);
  assert.equal((await caught(await boot(3))).text, 'page 2', 'a new build whose download fails');
  online = false;
  assert.equal((await caught(await boot(4))).text, 'page 2');
});

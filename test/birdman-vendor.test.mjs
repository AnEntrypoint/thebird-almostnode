import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const dir = new URL('../web/vendor/birdman/', import.meta.url);
const client = readFileSync(new URL('client.js', dir), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));

test('the vendored client matches its manifest', () => {
  assert.equal(createHash('sha256').update(client).digest('hex'), manifest.client.sha256);
});

test('the manifest names the Birdman commit the client came from', () => {
  assert.match(manifest.commit, /^[0-9a-f]{40}$/);
});

test('in a worker the client posts and listens on the worker scope, and accepts messages relayed by the page, which carry no source', async () => {
  const posted = [];
  const listeners = [];
  Object.assign(globalThis, {
    location: { origin: 'null' },
    addEventListener: (type, listener) => listeners.push([type, listener]),
    removeEventListener: () => {},
    postMessage: (...args) => posted.push(args),
  });
  try {
    const { Birdman } = await import(new URL('client.js', dir));
    const birdman = new Birdman();
    const ready = birdman.whenReady(1000);
    assert.deepEqual(posted, [[{ channel: 'birdman', direction: 'down', kind: 'hello', message: undefined }]]);
    const [type, receive] = listeners[0];
    assert.equal(type, 'message');
    receive({ source: null, data: { channel: 'birdman', direction: 'up', kind: 'ready' } });
    assert.equal(await ready, birdman);
    birdman.dispose();
  } finally {
    for (const key of ['location', 'addEventListener', 'removeEventListener', 'postMessage']) delete globalThis[key];
  }
});

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startRelay } from '../src/relay.js';
import { handleWispUpgrade, WISP_PATH } from '../src/wisp.js';

test('the relay serves a site isolated from other origins, in parts too, with the network beside it', async () => {
  const site = mkdtempSync(join(tmpdir(), 'thebird-relay-'));
  writeFileSync(join(site, 'index.html'), 'the desktop');
  const relay = await startRelay({ site });
  try {
    const whole = await fetch(relay.url);
    assert.equal(await whole.text(), 'the desktop');
    for (const [name, value] of [['opener-policy', 'same-origin'], ['embedder-policy', 'require-corp'], ['resource-policy', 'same-origin']]) assert.equal(whole.headers.get(`cross-origin-${name}`), value);
    const part = await fetch(relay.url, { headers: { range: 'bytes=4-10' } });
    assert.deepEqual([part.status, await part.text()], [206, 'desktop']);
    assert.equal((await fetch(`${relay.url}missing`)).status, 404);
    const socket = new WebSocket(new URL(WISP_PATH, relay.url));
    await new Promise((ok, no) => Object.assign(socket, { onopen: ok, onerror: () => no(new Error('no network')) }));
    for (const [path, headers] of [['//', {}], ['/elsewhere', {}], [WISP_PATH, { host: 'attacker.example', origin: 'http://attacker.example' }]]) {
      const refused = request(relay.url, { path, headers: { connection: 'upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...headers } });
      const ended = new Promise((ok) => refused.on('error', () => ok('closed')).on('response', ({ statusCode }) => ok(statusCode)).on('upgrade', () => ok('open')));
      refused.end();
      assert.equal(await ended, path === WISP_PATH ? 403 : 'closed', path);
    }
    assert.equal((await fetch(relay.url)).status, 200);
  } finally {
    await relay.close();
    rmSync(site, { recursive: true });
  }
});

const upgrade = (url, path, headers) => {
  const asked = request(url, { path, headers: { connection: 'upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...headers } });
  const ended = new Promise((ok) => asked.on('error', () => ok('closed')).on('response', ({ statusCode }) => ok(statusCode)).on('upgrade', (response, socket) => {
    socket.destroy();
    ok('open');
  }));
  asked.end();
  return ended;
};

test('a relay started for a page lets in that origin with the token of this run, and no other page', async () => {
  const pair = { origin: 'https://app.example', token: 'right-token' };
  const relay = await startRelay({ pair });
  try {
    assert.equal((await fetch(relay.url)).status, 404);
    for (const [path, origin, expected] of [
      [`${WISP_PATH}?pair=right-token`, pair.origin, 'open'],
      [WISP_PATH, pair.origin, 403],
      [`${WISP_PATH}?pair=wrong-token`, pair.origin, 403],
      [`${WISP_PATH}?pair=right-token`, 'https://other.example', 403],
      [`${WISP_PATH}?pair=right-token`, 'http://app.example', 403],
      [`${WISP_PATH}?pair=right-token`, 'null', 403],
    ]) assert.equal(await upgrade(relay.url, path, { origin }), expected, `${origin} ${path}`);
    assert.equal(await upgrade(relay.url, `${WISP_PATH}?pair=right-token`, { origin: pair.origin, host: 'attacker.example' }), 403);
  } finally {
    await relay.close();
  }
});

test('a page that paired reaches no address of this computer, also where the pages of the relay may', async () => {
  const pair = { origin: 'https://app.example', token: 'right-token' };
  const reached = [];
  const target = createServer().on('connection', (socket) => reached.push(socket.destroy()));
  const relay = createServer().on('upgrade', (req, socket, head) => handleWispUpgrade(req, socket, head, { pair, policy: { loopback: true, private: true } }));
  await once(target.listen(0, '127.0.0.1'), 'listening');
  await once(relay.listen(0, '127.0.0.1'), 'listening');
  try {
    const { port } = target.address();
    const asked = Buffer.concat([Buffer.from([1, 1, 0, 0, 0, 1, port & 255, port >> 8]), Buffer.from('127.0.0.1')]);
    for (const [headers, closed] of [[{ origin: pair.origin }, 0x48], [{}, 0x02]]) {
      const socket = Object.assign(new WebSocket(`ws://127.0.0.1:${relay.address().port}${WISP_PATH}?pair=right-token`, { headers }), { binaryType: 'arraybuffer' });
      const reason = new Promise((ok) => socket.addEventListener('message', ({ data }) => new Uint8Array(data)[0] === 4 && ok(new Uint8Array(data)[5])));
      await once(socket, 'open');
      socket.send(asked);
      assert.equal(await reason, closed);
      socket.close();
    }
    assert.equal(reached.length, 1);
  } finally {
    target.close();
    relay.close();
  }
});

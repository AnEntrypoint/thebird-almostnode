import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startRelay } from '../src/relay.js';
import { WISP_PATH } from '../src/wisp.js';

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

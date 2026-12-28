import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { fakeDirectory } from './support/fake-opfs.mjs';
import { createDesktopRoute } from '../src/desktop-host.js';

Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => fakeDirectory() }, configurable: true });
const shim = await import('../web/shims/fs.js');
const { desktopCommand } = await import('../web/desktop-command.js');

const ask = (port, { method = 'POST', headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const sent = request({ host: '127.0.0.1', port, path: '/__thebird/desktop', method, headers }, (res) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () => resolve({ status: res.statusCode, ...JSON.parse(Buffer.concat(chunks).toString()) }));
  });
  sent.on('error', reject);
  sent.end(body);
});

test('only the page the host serves reaches Freefall', async (t) => {
  const calls = [];
  const route = createDesktopRoute(async (op, args) => {
    calls.push([op, args]);
    if (op === 'stop') throw new Error('Freefall is not running');
    return { ran: op };
  });
  const server = createServer((req, res) => route(req, res, (value, status) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const own = `http://127.0.0.1:${port}`;
  const good = { origin: own, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
  const body = JSON.stringify({ op: 'act', args: { lines: ['click 1 2'] } });

  assert.deepEqual(await ask(port, { method: 'GET' }), { status: 200, desktop: true });
  assert.deepEqual(await ask(port, { headers: good, body }), { status: 200, value: { ran: 'act' } });
  assert.deepEqual(calls, [['act', { lines: ['click 1 2'] }]]);

  for (const headers of [{ ...good, origin: 'https://elsewhere.example' }, { ...good, origin: undefined }, { ...good, host: 'elsewhere.example', origin: 'http://elsewhere.example' }, { ...good, 'sec-fetch-site': 'cross-site' }]) {
    const sent = Object.fromEntries(Object.entries(headers).filter(([, value]) => value !== undefined));
    assert.equal((await ask(port, { headers: sent, body })).status, 403, JSON.stringify(sent));
  }
  assert.equal((await ask(port, { headers: { ...good, 'content-type': 'text/plain' }, body })).status, 415);
  assert.equal((await ask(port, { headers: good, body: '{' })).status, 400);
  assert.equal((await ask(port, { headers: good, body: JSON.stringify({ op: 'quit' }) })).status, 400);
  assert.equal(calls.length, 1);
  assert.deepEqual(await ask(port, { headers: good, body: JSON.stringify({ op: 'stop' }) }), { status: 502, error: 'Freefall is not running' });
});

test('a host started without the desktop says so and refuses calls', async () => {
  const sent = [];
  const req = (method) => ({ method, headers: { host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173' }, socket: { remoteAddress: '127.0.0.1' } });
  const route = createDesktopRoute(null);
  await route(req('GET'), null, (value, status) => sent.push([status, value.desktop]));
  await route(req('POST'), null, (value, status) => sent.push([status, value.error]));
  assert.deepEqual(sent, [[200, false], [404, 'this host was started without --desktop']]);
});

test('the desktop command saves the picture in the page and says where', async () => {
  await shim.hydrate();
  shim.mkdirSync('/workspace', { recursive: true });
  const picture = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 30, 1, 1, 0x11, 0]).toString('base64');
  const call = async (op) => (op === 'observe' ? { jpeg: picture, seq: 3, label: 'screen', mode: 'guide' } : ['typed']);
  const page = { offered: async () => true, call };
  const seen = await desktopCommand(['observe', '--image', 'shot.jpg'], { cwd: '/workspace' }, page);
  assert.equal(seen.exitCode, 0, seen.stderr);
  assert.deepEqual(JSON.parse(seen.stdout), { seq: 3, width: 30, height: 20, mode: 'guide', label: 'screen', image: '/workspace/shot.jpg' });
  assert.equal(shim.readFileSync('/workspace/shot.jpg').length, 15);
  assert.equal((await desktopCommand(['act'], {}, page)).exitCode, 2);
  const away = await desktopCommand(['observe'], {}, { offered: async () => false, call });
  assert.match(away.stderr, /thebird-web-host\.js start --desktop/);
});

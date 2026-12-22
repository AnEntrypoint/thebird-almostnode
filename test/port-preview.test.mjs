import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { Duplex } from 'node:stream';
import { createGuestFetch } from '../web/linux/guest-fetch.js';
import { createPortBridge } from '../web/port-bridge.js';
import { link } from '../web/rpc.js';

const realFetch = globalThis.fetch;
const passed = [];
globalThis.fetch = async (url) => {
  if (!(url instanceof Request)) return realFetch(url);
  passed.push(url.url);
  return new Response('from the site');
};
globalThis.self = globalThis;
Object.assign(globalThis, { registration: { scope: 'http://site.test/base/' } });
Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'http://site.test' } });
const routes = await import('../web/thebird-sw-routes.js');

const said = [];
const guest = createServer((q, s) => {
  const parts = [];
  q.on('data', (d) => parts.push(d));
  q.on('end', () => {
    if (q.url === '/login') { s.writeHead(302, { location: '/me', 'set-cookie': 'sid=1; HttpOnly' }); s.end(); }
    else if (q.url === '/away') { s.writeHead(301, { location: 'https://example.com/x' }); s.end(); }
    else if (q.url === '/other') { s.writeHead(301, { location: 'http://localhost:3000/y?z' }); s.end(); }
    else if (q.url === '/me') s.end([q.headers.cookie, q.headers.referer, q.headers.host].join('|'));
    else if (q.url === '/bytes') s.end(Buffer.concat(parts));
    else if (q.url === '/none') { s.statusCode = 204; s.end(); }
    else if (q.url === '/stream') { let n = 0; const t = setInterval(() => s.write('tick' + (++n)), 20); s.on('close', () => { clearInterval(t); said.push('closed'); }); }
    else { s.statusCode = 404; s.end(q.method + ' ' + q.url); }
  });
});

const dial = async () => {
  const socket = connect(guest.address().port, '127.0.0.1');
  await new Promise((resolve, reject) => socket.once('connect', resolve).once('error', reject));
  return Duplex.toWeb(socket);
};

const windows = [];
globalThis.clients = { matchAll: async () => windows, get: async (id) => windows.find((one) => one.id === id) };
const addWindow = (id, url, table) => windows.push({ id, url, heard: [], postMessage(message, [port]) { this.heard.push(message); if (table && !message.join) link(port, table); } });
const eventFor = (request, rest = {}) => ({ request, clientId: '', resultingClientId: '', ...rest });
const visit = (path, init, rest) => routes.serveThebird(eventFor(new Request(`http://site.test/base/__thebird/${path}`, init), rest), path.replace(/\?.*/, ''), false);

test('a preview reaches a server of the machine with every method, whole bytes, cookies, redirects and streams, and an open preview tab is not asked for the server', async (t) => {
  await new Promise((resolve) => guest.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    guest.closeAllConnections();
    guest.close();
  });
  addWindow('tab', 'http://site.test/base/__thebird/port/4866/');
  addWindow('idle', 'http://site.test/base/', { serves: () => false, owns: () => false });
  addWindow('host', 'http://site.test/base/', { serves: (port) => port === 4866, owns: (name) => name === 'work', ...createPortBridge(createGuestFetch(dial)) });

  const bare = await visit('port/4866?a=1');
  assert.deepEqual([bare.status, bare.headers.get('location')], [307, 'http://site.test/base/__thebird/port/4866/?a=1']);
  const missing = await visit('port/4866/x?y=1', { method: 'DELETE' }, { resultingClientId: 'made' });
  assert.deepEqual([missing.status, await missing.text()], [404, 'DELETE /x?y=1']);
  assert.equal(await routes.previewOf('made'), 4866);
  assert.equal(await routes.previewOf('tab'), 4866);
  assert.equal(await routes.previewOf('idle'), null);

  const bytes = Uint8Array.from({ length: 256 }, (_, at) => at);
  const echoed = await visit('port/4866/bytes', { method: 'POST', body: bytes });
  assert.deepEqual([...new Uint8Array(await echoed.arrayBuffer())], [...bytes]);
  const login = await visit('port/4866/login', { method: 'POST', body: 'user=a' });
  assert.deepEqual([login.status, login.headers.get('location'), login.headers.get('set-cookie')], [302, '/base/__thebird/port/4866/me', null]);
  assert.equal((await visit('port/4866/other')).headers.get('location'), '/base/__thebird/port/3000/y?z');
  assert.equal((await visit('port/4866/away')).headers.get('location'), 'https://example.com/x');
  assert.equal(await (await visit('port/4866/me')).text(), 'sid=1||localhost:4866');
  const none = await visit('port/4866/none');
  assert.deepEqual([none.status, none.body], [204, null]);

  const reader = (await visit('port/4866/stream')).body.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /^tick1/);
  assert.match(new TextDecoder().decode((await reader.read()).value), /^tick\d/);
  await reader.cancel();
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(said, ['closed']);

  const nobody = await visit('port/4867/');
  assert.deepEqual([nobody.status, await nobody.text()], [200, 'from the site']);
  passed.length = 0;
  const direct = new Request('http://localhost:4866/x');
  assert.equal(await (await routes.serveLocal(eventFor(direct, { clientId: 'tab' }), new URL(direct.url))).text(), 'GET /x');
  const unasked = new Request('http://localhost:4868/x');
  assert.equal(await (await routes.serveLocal(eventFor(unasked, { clientId: 'idle' }), new URL(unasked.url))).text(), 'from the site');
  const unheld = new Request('http://localhost:4867/x');
  assert.equal(await (await routes.serveLocal(eventFor(unheld, { clientId: 'tab' }), new URL(unheld.url))).text(), 'from the site');
  assert.deepEqual(passed, ['http://localhost:4868/x', 'http://localhost:4867/x']);
});

test('a page that joins a machine is handed to the page that runs it, and is told when no page does', async () => {
  const { port1, port2 } = new MessageChannel();
  await routes.joinMachine('work', port2);
  assert.deepEqual(windows.find(({ id }) => id === 'host').heard.at(-1), { join: 'work' });
  assert.ok(windows.find(({ id }) => id === 'idle').heard.every((message) => !message.join));
  port1.close();
  const lost = new MessageChannel();
  const told = new Promise((resolve) => link(lost.port1, { ready: resolve }));
  await routes.joinMachine('other', lost.port2);
  assert.match((await told).error, /another tab holds this Linux machine but does not answer/);
  lost.port1.close();
  lost.port2.close();
});

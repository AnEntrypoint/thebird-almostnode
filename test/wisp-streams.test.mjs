import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { connect, createServer as createTcpServer } from 'node:net';
import { handleWispUpgrade, WISP_PATH } from '../src/wisp.js';

const [CONNECT, DATA, CLOSE] = [1, 2, 4];

const listen = async (server) => {
  await once(server.listen(0, '127.0.0.1'), 'listening');
  return server.address().port;
};

const packet = (type, id, payload) => {
  const head = Buffer.alloc(5);
  head[0] = type;
  head.writeUInt32LE(id, 1);
  return Buffer.concat([head, payload]);
};
const connectPacket = (id, port, host = '127.0.0.1') => packet(CONNECT, id, Buffer.from([1, port & 255, port >> 8, ...Buffer.from(host)]));

const until = async (check) => {
  for (let tries = 0; tries < 100 && !check(); tries += 1) await new Promise((ok) => setTimeout(ok, 20));
  return check();
};

const relayed = async (t, { resolve, onTarget }) => {
  const open = new Set();
  const target = createTcpServer((socket) => {
    open.add(socket.on('error', () => {}).on('close', () => open.delete(socket)));
    onTarget?.(socket);
  });
  const relay = createHttpServer();
  relay.on('upgrade', (req, socket, head) => handleWispUpgrade(req, socket, head, { policy: { loopback: true }, resolve }));
  const [port, relayPort] = [await listen(target), await listen(relay)];
  t.after(() => {
    for (const socket of open) socket.destroy();
    target.close();
    relay.close();
  });
  return { open, port, url: `ws://127.0.0.1:${relayPort}${WISP_PATH}` };
};

const join = async (t, url) => {
  const ws = Object.assign(new WebSocket(url), { binaryType: 'arraybuffer' });
  await once(ws, 'open');
  t.after(() => ws.close());
  return ws;
};

test('a second connect for an open stream id closes that stream as invalid and leaves no target connection open', async (t) => {
  const { open, port, url } = await relayed(t, {});
  const ws = await join(t, url);
  const closes = [];
  ws.addEventListener('message', ({ data }) => {
    const bytes = Buffer.from(data);
    if (bytes[0] === CLOSE) closes.push([bytes.readUInt32LE(1), bytes[5]]);
  });
  ws.send(connectPacket(7, port));
  assert.ok(await until(() => open.size === 1));
  ws.send(connectPacket(7, port));
  assert.ok(await until(() => closes.length === 1), 'no close packet');
  assert.deepEqual(closes, [[7, 0x41]]);
  assert.ok(await until(() => open.size === 0), `${open.size} target connections still open`);
  ws.send(connectPacket(7, port));
  assert.ok(await until(() => open.size === 1), 'the id is reusable after the close');
});

test('what a program sends while its host is still looked up arrives, in order', async (t) => {
  let got = '';
  const found = Promise.withResolvers();
  const { port, url } = await relayed(t, { resolve: () => found.promise, onTarget: (socket) => socket.on('data', (bytes) => { got += bytes; }) });
  const ws = await join(t, url);
  ws.send(connectPacket(1, port, 'slow.example'));
  ws.send(packet(DATA, 1, Buffer.from('early ')));
  ws.send(packet(DATA, 1, Buffer.from('bird')));
  setTimeout(found.resolve, 50, '127.0.0.1');
  assert.ok(await until(() => got === 'early bird'), `got ${JSON.stringify(got)}`);
});

test('a page that stops reading makes the relay stop reading too', async (t) => {
  let sent = 0;
  const part = Buffer.alloc(1 << 20);
  const { port, url } = await relayed(t, { onTarget(socket) {
    const more = () => {
      while (sent < 256 && socket.write(part)) sent += 1;
      socket.once('drain', () => (sent += 1) && more());
    };
    more();
  } });
  const { hostname, port: relayPort, pathname } = new URL(url);
  const lazy = connect(relayPort, hostname);
  t.after(() => lazy.destroy());
  lazy.write(`GET ${pathname} HTTP/1.1\r\nhost: ${hostname}:${relayPort}\r\nconnection: upgrade\r\nupgrade: websocket\r\nsec-websocket-version: 13\r\nsec-websocket-key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
  await once(lazy, 'data');
  lazy.pause();
  const asked = connectPacket(1, port);
  lazy.write(Buffer.concat([Buffer.from([0x82, 0x80 | asked.length, 0, 0, 0, 0]), asked]));
  assert.ok(await until(() => sent > 0), 'nothing was sent');
  let before = -1;
  while (before !== sent) {
    before = sent;
    await new Promise((ok) => setTimeout(ok, 200));
  }
  assert.ok(sent < 64, `the relay took ${sent} MiB for a page that reads nothing`);
  lazy.resume();
  assert.ok(await until(() => sent >= 64), 'the stream does not go on when the page reads again');
});

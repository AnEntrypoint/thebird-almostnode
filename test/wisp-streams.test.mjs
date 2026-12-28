import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { handleWispUpgrade, WISP_PATH } from '../src/wisp.js';

const listen = (server) => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server.address().port)));

const connectPacket = (id, port) => {
  const host = Buffer.from('127.0.0.1');
  const bytes = Buffer.alloc(8 + host.length);
  bytes[0] = 1;
  bytes.writeUInt32LE(id, 1);
  bytes[5] = 1;
  bytes.writeUInt16LE(port, 6);
  host.copy(bytes, 8);
  return bytes;
};

const until = async (check) => {
  for (let tries = 0; tries < 100 && !check(); tries += 1) await new Promise((ok) => setTimeout(ok, 20));
  return check();
};

test('a second connect for an open stream id closes that stream as invalid and leaves no target connection open', async () => {
  const open = new Set();
  const target = createTcpServer((socket) => {
    open.add(socket);
    socket.on('close', () => open.delete(socket));
  });
  const targetPort = await listen(target);
  const relay = createHttpServer();
  relay.on('upgrade', (req, socket, head) => handleWispUpgrade(req, socket, head, { policy: { loopback: true } }));
  const relayPort = await listen(relay);
  const closes = [];
  const ws = new WebSocket(`ws://127.0.0.1:${relayPort}${WISP_PATH}`);
  ws.binaryType = 'arraybuffer';
  ws.addEventListener('message', ({ data }) => {
    const bytes = Buffer.from(data);
    if (bytes[0] === 4) closes.push([bytes.readUInt32LE(1), bytes[5]]);
  });
  try {
    await new Promise((ok) => ws.addEventListener('open', ok));
    ws.send(connectPacket(7, targetPort));
    assert.ok(await until(() => open.size === 1));
    ws.send(connectPacket(7, targetPort));
    assert.ok(await until(() => closes.length === 1), 'no close packet');
    assert.deepEqual(closes, [[7, 0x41]]);
    assert.ok(await until(() => open.size === 0), `${open.size} target connections still open`);
    ws.send(connectPacket(7, targetPort));
    assert.ok(await until(() => open.size === 1), 'the id is reusable after the close');
  } finally {
    ws.close();
    relay.closeAllConnections();
    relay.close();
    for (const socket of open) socket.destroy();
    target.close();
  }
});

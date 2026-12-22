import { test } from 'node:test';
import assert from 'node:assert/strict';
import { framePort } from '../guest/network/frame-port.js';
import { link } from '../guest/network/rpc.js';

const joined = (size) => {
  const ports = [];
  const send = (to) => (bytes) => {
    for (let at = 0; at < bytes.length; at += size) ports[to].take(bytes.slice(at, at + size));
  };
  ports.push(framePort(send(1)), framePort(send(0)));
  return ports;
};

for (const size of [1, 7, 65536]) {
  test(`calls with text and bytes cross a stream that is cut every ${size} bytes`, async () => {
    const [near, far] = joined(size);
    link(far, { echo: (...args) => args, fails: () => Promise.reject(new Error('no such file')) });
    const peer = link(near);
    const bytes = Uint8Array.from({ length: 1000 }, (_, at) => at % 256);
    const [text, part, nested] = await peer.echo('zwölf ✓', bytes, { list: [bytes.subarray(3, 9), null, 1.5] });
    assert.equal(text, 'zwölf ✓');
    assert.deepEqual([...part], [...bytes]);
    assert.deepEqual([[...nested.list[0]], nested.list[1], nested.list[2]], [[3, 4, 5, 6, 7, 8], null, 1.5]);
    await assert.rejects(peer.fails(), /no such file/);
    assert.deepEqual((await Promise.all([peer.echo(1), peer.echo(2), peer.echo(3)])).flat(), [1, 2, 3]);
  });
}

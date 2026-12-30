import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesktopTool } from 'gm-lib';
import { startProviderServer } from 'gm-lib/testing';

globalThis.window = { location: { origin: 'https://thebird.test' }, addEventListener() {}, removeEventListener() {}, postMessage() {} };

const { start } = await import('../web/vendor/freddie/host.js');

const usage = { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 };
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 2, 0, 3, 3, 1, 34, 0, 2, 17, 1, 3, 17, 1, 0xff, 0xd9]).toString('base64');

test('Freddie is shown the pictures of the desktop tool', async () => {
  const host = { fsOp: async () => ({}), bash: async () => ({ ok: true, exitCode: 0, output: '' }), desktop: async () => ({ jpeg, mode: 'background', seq: 1 }) };
  const stub = await startProviderServer((_request, index) => (index === 0 ? { usage, tools: [{ name: 'desktop', args: { op: 'observe' } }] } : { usage, text: 'seen' }));
  const freddie = await start({ host, tools: [createDesktopTool(host)], gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }) });
  try {
    const turn = await freddie.prompt('look at the screen');
    assert.deepEqual(turn.reason, { kind: 'completed' });
    const [result] = turn.events.filter((event) => event.type === 'tool/result').map((event) => event.data.message.content[0]);
    assert.equal(result.isError, false);
    const picture = result.content.find((block) => block.type === 'image').attachment;
    assert.deepEqual({ ...picture, attachmentId: undefined }, { attachmentId: undefined, mediaType: 'image/jpeg', bytes: 23, width: 3, height: 2 });
    const sent = stub.requests[1].body.messages.flatMap((message) => (Array.isArray(message.content) ? message.content : [])).filter((part) => part.type === 'image_url');
    assert.deepEqual(sent.map((part) => part.image_url.url), [`data:image/jpeg;base64,${jpeg}`]);
    assert.match(JSON.stringify(stub.requests[1].body.messages), /background/);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

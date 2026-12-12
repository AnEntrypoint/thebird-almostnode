import test from 'node:test';
import assert from 'node:assert/strict';
import { requestBody } from '../web/gm-provider.js';
import { expandFileRefs } from '../web/gm-refs.js';

test('the anthropic request marks the system prompt and the last tool as cacheable', () => {
  const tool = (name) => ({ name, description: '', inputSchema: {} });
  const body = requestBody({ provider: { protocol: 'anthropic-messages', model: 'm', models: {} }, system: 'sys', messages: [{ role: 'user', content: 'hi' }], tools: [tool('a'), tool('b')] });
  assert.deepEqual(body.system, [{ type: 'text', text: 'sys', cache_control: { type: 'ephemeral' } }]);
  assert.deepEqual(body.tools.map((entry) => Boolean(entry.cache_control)), [false, true]);
});

test('@path references are appended as file blocks, and a missing path is left alone', async () => {
  const fsOp = async ({ path }) => {
    if (path === 'a.txt') return { text: 'hello', binary: false };
    throw new Error('ENOENT');
  };
  assert.equal(await expandFileRefs('look at @a.txt and @nope', fsOp), 'look at @a.txt and @nope\n\n<file path="a.txt">\nhello\n</file>');
  assert.equal(await expandFileRefs('mail me@x.com', fsOp), 'mail me@x.com');
});

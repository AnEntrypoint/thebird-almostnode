import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { json } from 'node:stream/consumers';
import { test } from 'node:test';
import { lookAtFreddie } from '../guest/drive/ai.js';

const freddie = async (t, { configured, running }) => {
  const values = {
    'llm.providers': { providers: [{ provider: 'one', displayName: 'One', settingsNs: 'llm', settingsPath: ['providers', 'one'], active: true }] },
    'settings.describe': { namespaces: [{ ns: 'llm', value: { providers: { one: { apiKeyEnv: 'ONE_KEY' } } } }] },
    'credentials.describe': { credentials: { ONE_KEY: { configured } } },
    'session.list': { items: running.map((each) => ({ running: each })) },
  };
  const server = createServer(async (request, response) => {
    const { rpcId, method } = await json(request);
    assert.equal(request.url, `/api/${method}`);
    response.end(JSON.stringify({ type: 'server-response', rpcId, result: { ok: true, value: values[method] } }));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return lookAtFreddie(server.address().port);
};

test('the overview says whether a model can be used, and how many agents work', async (t) => {
  assert.equal((await freddie(t, { configured: true, running: [] })).value, 'Ready: One');
  assert.equal((await freddie(t, { configured: true, running: [true, false, true] })).value, 'Ready: One. 2 agents at work');
  const { value, level, action } = await freddie(t, { configured: false, running: [] });
  assert.deepEqual([value, level, action.do], ['No model has a key yet', 'attention', 'freddie']);
});

test('the overview says that Freddie is not started', async () => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  await once(server, 'close');
  assert.equal((await lookAtFreddie(port)).value, 'Not started');
});

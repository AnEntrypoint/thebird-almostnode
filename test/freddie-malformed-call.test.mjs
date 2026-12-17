import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { createFsOps } from 'gm-lib';
import { fakeDirectory, fakeStore } from './support/fake-opfs.mjs';
import { start } from '../web/vendor/freddie/host.js';

const chunk = (delta, finish = null) => `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
const usage = `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 5, completion_tokens: 2 } })}\n\ndata: [DONE]\n\n`;

const malformedProvider = () => {
  let requests = 0;
  const server = createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      requests += 1;
      response.writeHead(200, { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' });
      if (requests === 1) response.end(chunk({ tool_calls: [{ index: 0, id: 'call_bad', type: 'function', function: { name: 'Bash', arguments: '{"command": ls -la}' } }] }) + chunk({}, 'tool_calls') + usage);
      else response.end(chunk({ content: `reply ${requests}` }) + chunk({}, 'stop') + usage);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/v1`, count: () => requests, close: () => new Promise((done) => server.close(done)) })));
};

test('a tool call the model wrote as invalid JSON does not make every later turn of the session fail', async () => {
  const stub = await malformedProvider();
  const dir = mkdtempSync(join(tmpdir(), 'freddie-malformed-'));
  const run = createFsOps(fs, { root: dir, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, dir));
  const freddie = await start({
    host: { fsOp: (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) }), home: '/workspace', bash: async () => ({ ok: true, exitCode: 0, output: '' }) },
    gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }),
    store: fakeStore(fakeDirectory()),
    ui: true,
  });
  const call = async (method, payload) => JSON.parse(await (await freddie.fetch(new Request(`http://freddie.internal/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method, payload }),
  }))).text()).result;
  try {
    const workspace = await call('workspace.create', { path: '/workspace' });
    const created = await call('session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
    const sessionId = created.value.sessionId;
    const say = async (text) => {
      await call('session.prompt', { sessionId, content: [{ type: 'text', text }] });
      await freddie.ctx.get('agents').get(sessionId)?.whenIdle();
      await new Promise((resolve) => setTimeout(resolve, 150));
    };
    await say('first');
    await say('second');
    const history = JSON.stringify((await call('session.history', { sessionId })).value.events);
    assert.ok(!history.includes('is not valid JSON'), 'a later turn failed on the malformed call');
    assert.match(history, /reply \d/);
    assert.ok(stub.count() >= 3, `the provider was asked ${stub.count()} times`);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

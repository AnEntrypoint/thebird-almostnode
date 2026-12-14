import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
import { startStubOpenAi } from './support/stub-openai.mjs';
import { fakeStore } from './support/fake-opfs.mjs';
import { start } from '../web/vendor/freddie/host.js';

const BASE = 'http://freddie.internal';

const rooted = (root) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) });
};

const call = async (freddie, method, payload) => {
  const rpcId = crypto.randomUUID();
  const response = await freddie.fetch(new Request(`${BASE}/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId, method, payload }),
  }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.rpcId, rpcId);
  return body.result;
};

test('the page host serves the Freddie web API: a prompt sent over the fetch tunnel writes a file and streams its events', async () => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-ui-host-'));
  const usage = { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 };
  const stub = await startStubOpenAi({
    respond: (_request, count) => {
      if (count === 1) return { usage, toolCalls: [{ name: 'write', args: { file_path: 'ui.txt', content: 'FROM-UI' } }] };
      if (count === 2) return { usage, toolCalls: [{ name: 'thebird_desktop', args: { action: 'list' } }] };
      return { usage, text: 'wrote ui.txt' };
    },
  });
  const desktopCalls = [];
  const freddie = await start({
    desktop: async (command) => {
      desktopCalls.push(command);
      return { interfaces: [{ id: 'term:primary', kind: 'terminal' }] };
    },
    host: { fsOp: rooted(root), bash: async () => ({ ok: true, exitCode: 0, output: '' }) },
    gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: `http://127.0.0.1:${stub.port}/v1` }),
    store: fakeStore(),
    ui: true,
  });
  const abort = new AbortController();
  try {
    const described = await call(freddie, 'host.describe', {});
    assert.equal(described.ok, true);
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    assert.equal(workspace.ok, true, JSON.stringify(workspace));
    const created = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
    assert.equal(created.ok, true, JSON.stringify(created));
    const mux = await freddie.fetch(new Request(`${BASE}/api/events.mux`, { signal: abort.signal }));
    assert.equal(mux.headers.get('content-type'), 'text/event-stream');
    const reader = mux.body.getReader();
    const decoder = new TextDecoder();
    const prompted = await call(freddie, 'session.prompt', { sessionId: created.value.sessionId, content: [{ type: 'text', text: 'write ui.txt' }] });
    assert.equal(prompted.ok, true, JSON.stringify(prompted));
    let seen = '';
    while (!/turn\/end|wrote ui\.txt/.test(seen)) {
      const { value, done } = await reader.read();
      if (done) break;
      seen += decoder.decode(value, { stream: true });
    }
    assert.match(seen, /wrote ui\.txt/);
    assert.deepEqual(desktopCalls, [{ action: 'list', op: 'list' }]);
    assert.match(seen, /term:primary/);
    assert.ok(stub.requests[0].tools.includes('thebird_desktop'));
    assert.equal(readFileSync(join(root, 'ui.txt'), 'utf8'), 'FROM-UI');
    const listed = await call(freddie, 'session.list', {});
    assert.equal(listed.ok, true);
  } finally {
    abort.abort();
    await freddie.dispose();
    await stub.close();
  }
});

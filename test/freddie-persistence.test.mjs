import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
import { startStubOpenAi } from './support/stub-openai.mjs';
import { fakeDirectory, fakeStore } from './support/fake-opfs.mjs';
import { start } from '../web/vendor/freddie/host.js';

const BASE = 'http://freddie.internal';

const call = async (freddie, method, payload) => {
  const rpcId = crypto.randomUUID();
  const response = await freddie.fetch(new Request(`${BASE}/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId, method, payload }),
  }));
  return (await response.json()).result;
};

const rooted = (root) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) });
};

const boot = (store, stub, root) => start({
  desktop: async () => ({ interfaces: [] }),
  host: { fsOp: rooted(root), bash: async () => ({ ok: true, exitCode: 0, output: '' }) },
  gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: `http://127.0.0.1:${stub.port}/v1` }),
  store,
  ui: true,
});

test('sessions, workspaces and settings written through the page store come back after a reboot, and a second store sees none', async () => {
  const stub = await startStubOpenAi({ respond: () => ({ usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 }, text: 'persisted reply' }) });
  const root = fakeDirectory();
  const dir = mkdtempSync(join(tmpdir(), 'freddie-persist-'));
  const first = await boot(fakeStore(root), stub, dir);
  let sessionId;
  try {
    const workspace = await call(first, 'workspace.create', { path: '/workspace' });
    assert.equal(workspace.ok, true, JSON.stringify(workspace));
    const created = await call(first, 'session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
    assert.equal(created.ok, true, JSON.stringify(created));
    sessionId = created.value.sessionId;
    const mux = await first.fetch(new Request(`${BASE}/api/events.mux`));
    const reader = mux.body.getReader();
    assert.equal((await call(first, 'session.prompt', { sessionId, content: [{ type: 'text', text: 'remember me' }] })).ok, true);
    let seen = '';
    const decoder = new TextDecoder();
    while (!/persisted reply/.test(seen) || !/turn\/end/.test(seen)) {
      const { value, done } = await reader.read();
      if (done) break;
      seen += decoder.decode(value, { stream: true });
    }
    await reader.cancel();
    const described = await call(first, 'settings.describe', {});
    assert.equal(described.ok, true, JSON.stringify(described));
    assert.equal(described.value.writable, true);
    const updated = await call(first, 'settings.update', { ns: 'agent-loop', patch: { maxParallelToolCalls: 3 } });
    assert.equal(updated.ok, true, JSON.stringify(updated));
  } finally {
    await first.dispose();
  }
  const second = await boot(fakeStore(root), stub, dir);
  try {
    const listed = await call(second, 'session.list', {});
    assert.equal(listed.ok, true, JSON.stringify(listed));
    assert.ok(JSON.stringify(listed.value).includes(sessionId), 'the earlier session is listed after a reboot');
    const history = await call(second, 'session.history', { sessionId });
    assert.equal(history.ok, true, JSON.stringify(history));
    assert.match(JSON.stringify(history.value), /persisted reply/);
    const workspaces = await call(second, 'workspace.list', {});
    assert.match(JSON.stringify(workspaces.value), /\/workspace/);
    const described = await call(second, 'settings.describe', {});
    assert.equal(described.value.namespaces.find((entry) => entry.ns === 'agent-loop').value.maxParallelToolCalls, 3);
  } finally {
    await second.dispose();
  }
  const other = await boot(fakeStore(fakeDirectory()), stub, dir);
  try {
    const listed = await call(other, 'session.list', {});
    assert.equal(JSON.stringify(listed.value).includes(sessionId), false, 'a second sandbox store lists nothing of the first');
    const described = await call(other, 'settings.describe', {});
    assert.equal(described.value.namespaces.find((entry) => entry.ns === 'agent-loop').value.maxParallelToolCalls, 10);
  } finally {
    await other.dispose();
    await stub.close();
  }
});

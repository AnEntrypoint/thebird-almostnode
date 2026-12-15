import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
import { startProviderServer } from 'gm-lib/testing';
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

const settled = async (freddie, sessionId) => {
  for (let waited = 0; waited < 20000; waited += 50) {
    const listed = await call(freddie, 'session.list', {});
    const item = listed.value.items.find((entry) => entry.sessionId === sessionId);
    if (item && !item.running && !item.blank) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error(`session ${sessionId} never settled`);
};

const rooted = (root) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) });
};

const boot = (store, stub, root) => start({
  host: { fsOp: rooted(root), bash: async () => ({ ok: true, exitCode: 0, output: '' }) },
  gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }),
  store,
  ui: true,
});

test('an archived session stays in session.list and in the archive set after a reboot, so a client that lists sessions must also hide the archive set', async () => {
  const stub = await startProviderServer(() => ({ usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 }, text: 'ok' }));
  const root = fakeDirectory();
  const dir = mkdtempSync(join(tmpdir(), 'freddie-archive-'));
  const first = await boot(fakeStore(root), stub, dir);
  let kept;
  let archived;
  try {
    const workspace = await call(first, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const superagent = await call(first, 'session.create', { cwd: '/workspace', workspaceId, agentPreset: 'superagent' });
    const standard = await call(first, 'session.create', { cwd: '/workspace', workspaceId });
    assert.equal(superagent.ok, true, JSON.stringify(superagent));
    assert.equal(standard.ok, true, JSON.stringify(standard));
    kept = superagent.value.sessionId;
    archived = standard.value.sessionId;
    for (const sessionId of [kept, archived]) {
      assert.equal((await call(first, 'session.prompt', { sessionId, content: [{ type: 'text', text: 'hello' }] })).ok, true);
      await settled(first, sessionId);
    }
    const result = await call(first, 'workspace.archiveSession', { sessionId: archived });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(result.value.archivedSessionIds, [archived]);
  } finally {
    await first.dispose();
  }
  const second = await boot(fakeStore(root), stub, dir);
  try {
    const workspaces = await call(second, 'workspace.list', {});
    assert.deepEqual(workspaces.value.archivedSessionIds, [archived]);
    const listed = await call(second, 'session.list', {});
    const ids = listed.value.items.map((item) => item.sessionId);
    assert.ok(ids.includes(archived), 'the archived session is still listed');
    assert.ok(ids.includes(kept), 'the other session is listed');
  } finally {
    await second.dispose();
    await stub.close();
  }
});

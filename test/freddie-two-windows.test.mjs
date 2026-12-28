import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { createFsOps } from 'gm-lib';
import { startProviderServer } from 'gm-lib/testing';
import { fakeDirectory, fakeStore } from './support/fake-opfs.mjs';
import { start } from '../web/vendor/freddie/host.js';

const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };

const windowOf = async (stub, dir, store, seen = []) => {
  const run = createFsOps(fs, { root: dir, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, dir));
  const freddie = await start({
    host: { fsOp: (payload) => seen.push(payload) && run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) }), home: '/workspace', bash: async () => ({ ok: true, exitCode: 0, output: '' }) },
    gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }),
    store,
    ui: true,
  });
  const call = async (method, payload) => JSON.parse(await (await freddie.fetch(new Request(`http://freddie.internal/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method, payload }),
  }))).text()).result;
  const say = async (sessionId, text) => {
    const accepted = await call('session.prompt', { sessionId, content: [{ type: 'text', text }] });
    await freddie.ctx.get('agents').get(sessionId)?.whenIdle();
    await new Promise((resolve) => setTimeout(resolve, 150));
    return accepted;
  };
  return { freddie, call, say };
};

test('a second window that wrote to a session does not let the first window append over it: the log stays whole and readable', async () => {
  const stub = await startProviderServer(() => ({ usage, text: 'ok' }));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-two-windows-'));
  const store = fakeStore(fakeDirectory());
  const windows = [];
  try {
    const first = await windowOf(stub, dir, store);
    windows.push(first);
    const workspace = await first.call('workspace.create', { path: '/workspace' });
    const created = await first.call('session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
    const sessionId = created.value.sessionId;
    await first.say(sessionId, 'from the first window');
    const second = await windowOf(stub, dir, store);
    windows.push(second);
    await second.say(sessionId, 'from the second window');
    await first.say(sessionId, 'from the first window again');
    const third = await windowOf(stub, dir, store);
    windows.push(third);
    const history = await third.call('session.history', { sessionId });
    assert.equal(history.ok, true, JSON.stringify(history));
    const seqs = history.value.events.map((entry) => entry.event.seq);
    assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
    assert.equal(new Set(seqs).size, seqs.length);
    const text = JSON.stringify(history.value.events);
    assert.match(text, /from the second window/);
    assert.doesNotMatch(text, /from the first window again/);
    const again = await third.say(sessionId, 'from the third window');
    assert.equal(again.ok, true, JSON.stringify(again));
  } finally {
    for (const one of windows) await one.freddie.dispose();
    await stub.close();
  }
});

test('deleting a session asks the file system for a fresh read of its gm record, so a window with a stale copy still removes it', async () => {
  const stub = await startProviderServer(() => ({ usage, text: 'ok' }));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-delete-fresh-'));
  const seen = [];
  const only = await windowOf(stub, dir, fakeStore(fakeDirectory()), seen);
  try {
    const workspace = await only.call('workspace.create', { path: '/workspace' });
    const created = await only.call('session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
    const sessionId = created.value.sessionId;
    await only.say(sessionId, 'hello');
    await only.freddie.ctx.get('agents').get(sessionId).dispose?.();
    const removed = await only.call('session.delete', { sessionId });
    assert.equal(removed.ok, true, JSON.stringify(removed));
    assert.ok(seen.some((payload) => payload.op === 'exists' && payload.fresh === true && String(payload.path).includes('.gm/sessions/')));
  } finally {
    await only.freddie.dispose();
    await stub.close();
  }
});

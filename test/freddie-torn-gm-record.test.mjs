import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { createFsOps } from 'gm-lib';
import { startProviderServer } from 'gm-lib/testing';
import { fakeDirectory, fakeStore } from './support/fake-opfs.mjs';
import { start } from '../web/vendor/freddie/host.js';

const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };

test('a gm mirror record torn by another window does not block reopening the session, and the next turn rewrites it', async () => {
  const stub = await startProviderServer(() => ({ usage, text: 'ok' }));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-torn-gm-'));
  const run = createFsOps(fs, { root: dir, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, dir));
  const store = fakeStore(fakeDirectory());
  const boot = () => start({
    host: { fsOp: (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) }), home: '/workspace', bash: async () => ({ ok: true, exitCode: 0, output: '' }) },
    gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }),
    store,
    ui: true,
  });
  const caller = (freddie) => async (method, payload) => JSON.parse(await (await freddie.fetch(new Request(`http://freddie.internal/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method, payload }),
  }))).text()).result;
  let freddie = await boot();
  try {
    let call = caller(freddie);
    const workspace = await call('workspace.create', { path: '/workspace' });
    const created = await call('session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
    const sessionId = created.value.sessionId;
    await call('session.prompt', { sessionId, content: [{ type: 'text', text: 'hello there' }] });
    await freddie.ctx.get('agents').get(sessionId).whenIdle();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await freddie.dispose();

    const gmDir = join(dir, '.gm', 'sessions');
    const [record] = readdirSync(gmDir);
    const whole = readFileSync(join(gmDir, record), 'utf8');
    writeFileSync(join(gmDir, record), whole.slice(0, 59));

    freddie = await boot();
    call = caller(freddie);
    const history = await call('session.history', { sessionId });
    assert.equal(history.ok, true, JSON.stringify(history));
    assert.ok(history.value.events.length > 0);

    await call('session.prompt', { sessionId, content: [{ type: 'text', text: 'and again' }] });
    await freddie.ctx.get('agents').get(sessionId).whenIdle();
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.doesNotThrow(() => JSON.parse(readFileSync(join(gmDir, record), 'utf8')));
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

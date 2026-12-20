import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
import { startProviderServer } from 'gm-lib/testing';
import { fakeStore } from './support/fake-opfs.mjs';
import { start } from '../web/vendor/freddie/host.js';
import manifest from '../web/vendor/freddie/manifest.json' with { type: 'json' };

const ROW_COMMANDS = { '@freddie/freddie-command-compact': 'compact', '@freddie/freddie-plan-mode': 'plan' };

const BASE = 'http://freddie.internal';

const rooted = (root) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) });
};

test('the page host answers the typert routes the Freddie UI calls, over the real services', async () => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-typert-'));
  writeFileSync(join(root, 'known.txt'), 'LISTME');
  mkdirSync(join(root, 'sub'));
  const stub = await startProviderServer(() => ({ usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }, text: 'ok' }));
  const freddie = await start({
    host: { fsOp: rooted(root), bash: async () => ({ ok: true, exitCode: 0, output: '' }) },
    gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }),
    store: fakeStore(),
    ui: true,
  });
  const call = async (method, payload) => {
    const rpcId = crypto.randomUUID();
    const response = await freddie.fetch(new Request(`${BASE}/api/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-request', rpcId, method, payload }) }));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.rpcId, rpcId);
    return body.result;
  };
  try {
    const workspace = await call('workspace.create', { path: '/workspace' });
    const created = await call('session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
    const { sessionId } = created.value;
    const request = (extra) => ({ args: { request: { sessionId, ...extra } } });

    const listed = await call('workspaceFiles/list', request({ path: '' }));
    assert.deepEqual(listed.value.value.entries, [{ name: 'known.txt', type: 'file', size: 6 }, { name: 'sub', type: 'directory' }]);
    assert.equal((await call('workspaceFiles/read', request({ path: 'known.txt' }))).value.value.text, 'LISTME');
    assert.equal((await call('workspaceFiles/list', request({ path: '../etc' }))).value.error.code, 'workspace-file/outside-workspace');

    assert.deepEqual((await call('sessionArtifacts/list', request({}))).value.value.items, []);
    const put = await call('sessionArtifacts/put', request({ name: 'plan', kind: 'plan', content: 'ship it', ifRevision: 0 }));
    assert.equal(put.value.ok, true, JSON.stringify(put));
    assert.deepEqual((await call('sessionArtifacts/list', request({}))).value.value.items.map((item) => [item.name, item.content]), [['plan', 'ship it']]);

    const commands = await call('commands/list', { args: { agentId: sessionId } });
    assert.equal(commands.ok, true);
    assert.deepEqual(commands.value.map((command) => command.name).sort(), Object.entries(ROW_COMMANDS).filter(([row]) => manifest.presetRows.includes(row)).map(([, name]) => name).sort());
    assert.deepEqual(await call('dynamicCordisRunner/inventory', { args: {} }), { ok: true, value: [] });
    assert.deepEqual(await call('dynamicCordisRunner/syncInspectManifest', { args: { providers: [] } }), { ok: true, value: null });

    const plugins = (await call('pluginInventory/list', { args: {} })).value.entries;
    assert.ok(plugins.some((entry) => entry.moduleName === '@freddie/freddie-session-artifacts' && entry.fiberPhase === 'active'));
    assert.equal((await call('workspaceFiles/stat', { args: { request: { path: 'known.txt' } } })).value.error.code, 'workspace-file/root-unavailable');
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

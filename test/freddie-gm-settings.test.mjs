import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
import { requestView, startProviderServer } from 'gm-lib/testing';
import { fakeStore } from './support/fake-opfs.mjs';
import { applyGm, onGmChange } from '../web/settings-panel.js';
import { followProtocol } from '../web/freddie-page.js';
import { start } from '../web/vendor/freddie/host.js';

const BASE = 'http://freddie.internal';
const REF = 'THEBIRD_GM_API_KEY';
const usage = { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 };

const rooted = (root) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) });
};

const memoryStorage = () => {
  const held = new Map();
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => held.set(key, String(value)), removeItem: (key) => held.delete(key) };
};

const boot = async ({ gm, stub }) => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-gm-settings-'));
  const store = fakeStore();
  const sent = [];
  const freddie = await start({
    host: { fsOp: rooted(root), bash: async () => ({ ok: true, exitCode: 0, output: '' }) },
    gm: () => globalThis.THEBIRD_GM,
    gmSync: { write: applyGm, subscribe: onGmChange },
    store,
    ui: true,
  });
  const call = async (method, payload) => {
    const rpcId = crypto.randomUUID();
    const response = await freddie.fetch(new Request(`${BASE}/api/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId, method, payload }),
    }));
    const text = await response.text();
    sent.push(text);
    assert.equal(response.status, 200);
    const body = JSON.parse(text);
    assert.equal(body.rpcId, rpcId);
    return body.result;
  };
  return { freddie, store, call, sent, stub };
};

const namespaceOf = async (call, ns) => {
  const described = await call('settings.describe', {});
  assert.equal(described.ok, true, JSON.stringify(described));
  return described.value.namespaces.find((row) => row.ns === ns);
};

const followEvents = (freddie, path) => {
  const abort = new AbortController();
  const decoder = new TextDecoder();
  const state = { text: '' };
  const done = (async () => {
    const response = await freddie.fetch(new Request(`${BASE}/api/${path}`, { signal: abort.signal }));
    const reader = response.body.getReader();
    for (;;) {
      const { value, done: finished } = await reader.read();
      if (finished) break;
      state.text += decoder.decode(value, { stream: true });
    }
  })().catch(() => {});
  const until = async (pattern) => {
    for (let waited = 0; !pattern.test(state.text); waited += 10) {
      assert.ok(waited < 3000, `no ${pattern} in the event stream: ${state.text.slice(-400)}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };
  return { state, until, stop: async () => { abort.abort(); await done; } };
};

const withGm = async (initial, run) => {
  const before = { storage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), gm: globalThis.THEBIRD_GM };
  Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true });
  globalThis.THEBIRD_GM = initial;
  try {
    await run();
  } finally {
    if (before.storage) Object.defineProperty(globalThis, 'localStorage', before.storage);
    else delete globalThis.localStorage;
    globalThis.THEBIRD_GM = before.gm;
  }
};

test('the Models page namespace is a view over the gm settings: the provider row, base URL, catalog and key come from THEBIRD_GM and the key is only ever described', async () => {
  const stub = await startProviderServer(() => ({ usage, text: 'ok' }));
  await withGm({ apiKey: 'key-one-secret', model: 'model-a', provider: 'acme', baseUrl: stub.url, fallbackModels: 'model-b' }, async () => {
    const { freddie, call, store, sent } = await boot({ stub });
    try {
      const models = await namespaceOf(call, 'llm-gm');
      assert.equal(models.value.baseURL, stub.url);
      assert.equal(models.value.displayName, 'acme');
      assert.equal(models.value.apiKeyEnv, REF);
      assert.deepEqual({ provider: models.base.provider, apiKeyEnv: models.base.apiKeyEnv }, { provider: 'gm', apiKeyEnv: REF });
      assert.equal('provider' in models.user, false);
      assert.equal('apiKeyEnv' in models.user, false);
      assert.deepEqual(models.value.models.map((model) => model.id), ['model-a', 'model-b']);
      assert.equal((await namespaceOf(call, 'agent-default-model')).value.model, 'model-a');
      const providers = await call('llm.providers', {});
      const row = providers.value.providers.find((entry) => entry.provider === 'gm');
      assert.deepEqual({ displayName: row.displayName, settingsNs: row.settingsNs, settingsPath: row.settingsPath, active: row.active }, { displayName: 'acme', settingsNs: 'llm-gm', settingsPath: [], active: true });
      const credential = await call('credentials.describe', { refs: [REF] });
      assert.deepEqual(credential.value.credentials[REF], { configured: true, source: 'page', writable: true });
      assert.equal(await store.text('settings.json'), undefined);
      assert.equal(sent.join('').includes('key-one-secret'), false);
    } finally {
      await freddie.dispose();
      await stub.close();
    }
  });
});

test('configuring through the Models page changes the gm settings, and the next Freddie turn reaches the new base URL with the new key and model', async () => {
  const first = await startProviderServer(() => ({ usage, text: 'answer-from-the-old-endpoint' }));
  const second = await startProviderServer(() => ({ usage, text: 'answer-from-the-new-endpoint' }));
  await withGm({ apiKey: 'key-one-secret', model: 'model-a', provider: 'acme', baseUrl: first.url, fallbackModels: '' }, async () => {
    const { freddie, call, store, sent } = await boot({});
    try {
      const events = followEvents(freddie, 'events.host');
      const mux = followEvents(freddie, 'events.mux');
      const models = await namespaceOf(call, 'llm-gm');
      const edited = await call('settings.mutate', { ns: 'llm-gm', expectedRevision: models.revision, ops: [
        { op: 'set', path: ['baseURL'], value: second.url },
        { op: 'set', path: ['models'], value: [{ id: 'model-c', name: 'Model C' }, { id: 'model-a' }] },
      ] });
      assert.equal(edited.ok, true, JSON.stringify(edited));
      const stored = await call('credentials.set', { ref: REF, value: 'key-two-secret' });
      assert.equal(stored.ok, true, JSON.stringify(stored));
      assert.deepEqual({ ...globalThis.THEBIRD_GM }, { apiKey: 'key-two-secret', model: 'model-c', provider: 'acme', baseUrl: second.url, fallbackModels: 'model-a' });
      assert.equal(JSON.parse(localStorage.getItem('thebird.gm')).baseUrl, second.url);
      await events.until(/credentials\/reference-updated/);
      assert.equal((await namespaceOf(call, 'agent-default-model')).value.model, 'model-c');
      assert.equal((await namespaceOf(call, 'llm-gm')).value.models[0].name, 'Model C');
      const workspace = await call('workspace.create', { path: '/workspace' });
      const created = await call('session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
      assert.equal(created.ok, true, JSON.stringify(created));
      const prompted = await call('session.prompt', { sessionId: created.value.sessionId, content: [{ type: 'text', text: 'hello' }] });
      assert.equal(prompted.ok, true, JSON.stringify(prompted));
      await mux.until(/answer-from-the-new-endpoint/);
      assert.equal(first.requests.length, 0);
      assert.equal(second.requests.length, 1);
      assert.equal(requestView(second.requests[0]).authorization, 'Bearer key-two-secret');
      assert.equal(requestView(second.requests[0]).model, 'model-c');
      const unset = await call('credentials.unset', { ref: REF });
      assert.equal(unset.ok, true);
      assert.equal(globalThis.THEBIRD_GM.apiKey, '');
      assert.deepEqual((await call('credentials.describe', { refs: [REF] })).value.credentials[REF], { configured: false, writable: true });
      await events.stop();
      await mux.stop();
      const everything = `${sent.join('')}${events.state.text}${mux.state.text}${await store.text('settings.json')}`;
      assert.equal(/key-(one|two)-secret/.test(everything), false);
      assert.match(await store.text('settings.json'), /Model C/);
      assert.equal(/baseURL|127\.0\.0\.1/.test(await store.text('settings.json')), false);
    } finally {
      await freddie.dispose();
      await first.close();
      await second.close();
    }
  });
});

test('configuring in the gm settings reaches an open Models page as owner events, and a stale revision is still a conflict', async () => {
  const stub = await startProviderServer(() => ({ usage, text: 'ok' }));
  await withGm({ apiKey: '', model: 'model-a', provider: 'acme', baseUrl: stub.url, fallbackModels: '' }, async () => {
    const { freddie, call, sent } = await boot({});
    try {
      const events = followEvents(freddie, 'events.host');
      const before = await namespaceOf(call, 'llm-gm');
      assert.deepEqual((await call('credentials.describe', { refs: [REF] })).value.credentials[REF], { configured: false, writable: true });
      applyGm({ provider: 'beta', model: 'model-z', fallbackModels: 'model-y', baseUrl: 'http://127.0.0.1:1/v1', apiKey: 'key-three-secret' });
      await events.until(/credentials\/reference-updated/);
      await events.until(/llm\/adapters-updated[\s\S]*settings\/document-updated|settings\/document-updated[\s\S]*llm\/adapters-updated/);
      const after = await namespaceOf(call, 'llm-gm');
      assert.equal(after.value.baseURL, 'http://127.0.0.1:1/v1');
      assert.equal(after.value.displayName, 'beta');
      assert.deepEqual(after.value.models.map((model) => model.id), ['model-z', 'model-y']);
      assert.ok(after.revision > before.revision);
      assert.equal((await namespaceOf(call, 'agent-default-model')).value.model, 'model-z');
      assert.equal((await call('llm.providers', {})).value.providers.find((entry) => entry.provider === 'gm').displayName, 'beta');
      assert.deepEqual((await call('credentials.describe', { refs: [REF] })).value.credentials[REF], { configured: true, source: 'page', writable: true });
      const stale = await call('settings.mutate', { ns: 'llm-gm', expectedRevision: before.revision, ops: [{ op: 'set', path: ['baseURL'], value: 'http://127.0.0.1:2/v1' }] });
      assert.equal(stale.ok, false);
      assert.equal(stale.error.code, 'settings-conflict');
      assert.equal(globalThis.THEBIRD_GM.baseUrl, 'http://127.0.0.1:1/v1');
      await events.stop();
      assert.equal(`${sent.join('')}${events.state.text}`.includes('key-three-secret'), false);
    } finally {
      await freddie.dispose();
      await stub.close();
    }
  });
});

test('choosing a fallback model as the default promotes it to the gm model and keeps the old one in the catalog', async () => {
  const stub = await startProviderServer(() => ({ usage, text: 'ok' }));
  await withGm({ apiKey: 'k', model: 'model-a', provider: 'acme', baseUrl: stub.url, fallbackModels: 'model-b, model-c' }, async () => {
    const { freddie, call, store } = await boot({});
    try {
      const saved = await call('settings.replace', { ns: 'agent-default-model', section: { provider: 'gm', model: 'model-c', reasoningEffort: 'high' } });
      assert.equal(saved.ok, true, JSON.stringify(saved));
      assert.deepEqual({ model: globalThis.THEBIRD_GM.model, fallbackModels: globalThis.THEBIRD_GM.fallbackModels }, { model: 'model-c', fallbackModels: 'model-b, model-a' });
      const selection = await namespaceOf(call, 'agent-default-model');
      assert.deepEqual({ model: selection.value.model, reasoningEffort: selection.value.reasoningEffort }, { model: 'model-c', reasoningEffort: 'high' });
      assert.deepEqual(JSON.parse(await store.text('settings.json')), { 'agent-default-model': { reasoningEffort: 'high' } });
    } finally {
      await freddie.dispose();
      await stub.close();
    }
  });
});

test('the protocol chosen in Settings is the one the next Freddie turn speaks', async () => {
  const stub = await startProviderServer(() => ({ usage, text: 'ok' }));
  await withGm({ apiKey: 'made-up-anthropic', model: 'model-a', provider: 'acme', baseUrl: stub.url, fallbackModels: '' }, async () => {
    const { freddie, call } = await boot({});
    try {
      followProtocol(freddie.ctx.get('agentEngine').routes);
      applyGm({ protocol: 'anthropic-messages' });
      const workspace = await call('workspace.create', { path: '/workspace' });
      const created = await call('session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
      await call('session.prompt', { sessionId: created.value.sessionId, content: [{ type: 'text', text: 'hello' }] });
      for (let waited = 0; stub.requests.length === 0; waited += 10) {
        assert.ok(waited < 10000, 'no model request');
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.match(stub.requests[0].url, /\/messages$/);
      assert.equal(stub.requests[0].headers['x-api-key'], 'made-up-anthropic');
    } finally {
      await freddie.dispose();
      await stub.close();
    }
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
import { startProviderServer } from 'gm-lib/testing';
import { claimFreddieStore, createStore } from '../web/freddie/store.js';
import { fakeDirectory } from './support/fake-opfs.mjs';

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

test('a takeover waits until the holding tab has finished its writes and closed its store, and a tab that does not answer keeps the store', async () => {
  const mount = `takeover-${crypto.randomUUID()}`;
  const holder = createStore(fakeDirectory());
  const order = [];
  const first = await claimFreddieStore(mount, { sandbox: 'default' });
  first.onTakeover = async () => {
    order.push('asked');
    const writing = holder.write('sessions/a.jsonl', 'last line\n').then(() => order.push('written'));
    await holder.close();
    order.push('closed');
    await writing;
    first.release();
  };
  await assert.rejects(claimFreddieStore(mount, { sandbox: 'default' }), { name: 'FreddieBusyError', message: /Choose "Use Freddie here"/ });
  const second = await claimFreddieStore(mount, { sandbox: 'default', takeover: true });
  order.push('claimed');
  assert.deepEqual(order, ['asked', 'written', 'closed', 'claimed']);
  assert.equal(await holder.text('sessions/a.jsonl'), 'last line\n');
  await assert.rejects(holder.write('sessions/a.jsonl', 'late\n'), { name: 'StoreClosedError' });
  second.onTakeover = () => {};
  await assert.rejects(claimFreddieStore(mount, { sandbox: 'work', takeover: true }), { name: 'FreddieBusyError', stuck: true, message: /on the sandbox "work" did not let go within 15 s/ });
  second.release();
  (await claimFreddieStore(mount, { sandbox: 'default' })).release();
});

test('Use Freddie here moves the running UI host between two tabs on one sandbox, one writer at a time', async () => {
  const stub = await startProviderServer(() => ({ usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }, text: 'ok' }));
  const opfs = fakeDirectory();
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
  globalThis.THEBIRD_GM = { apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url };
  const root = mkdtempSync(join(tmpdir(), 'takeover-'));
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  const gmHost = { fsOp: (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) }), bash: async () => ({ ok: true, exitCode: 0, output: '' }) };
  const tabA = await import('../web/freddie-page.js?tab=a');
  const tabB = await import('../web/freddie-page.js?tab=b');
  const seen = { a: [], b: [] };
  tabA.watchFreddieOwner((state) => seen.a.push(state));
  tabB.watchFreddieOwner((state) => seen.b.push(state));
  const told = { a: [], b: [] };
  tabA.postFreddieOwner({ postMessage: (message, origin) => told.a.push([message, origin]) });
  tabB.postFreddieOwner({ postMessage: (message, origin) => told.b.push([message, origin]) });
  try {
    const a = await tabA.startPageFreddie(gmHost, { ui: true });
    const workspace = await call(a, 'workspace.create', { path: '/workspace' });
    const created = await call(a, 'session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
    assert.equal(created.ok, true, JSON.stringify(created));
    const mux = (await a.fetch(new Request(`${BASE}/api/events.mux`))).body.getReader();
    assert.equal((await call(a, 'session.prompt', { sessionId: created.value.sessionId, content: [{ type: 'text', text: 'keep me' }] })).ok, true);
    const decoder = new TextDecoder();
    for (let text = ''; !/turn\/end/.test(text);) {
      const { value, done } = await mux.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    await mux.cancel();
    await assert.rejects(tabB.startPageFreddie(gmHost, { ui: true }), { name: 'FreddieBusyError' });
    const b = await tabB.startPageFreddie(gmHost, { ui: true, takeover: true });
    assert.deepEqual(seen, { a: ['here', 'moved'], b: ['busy', 'asking', 'here'] });
    const listed = await call(b, 'session.list', {});
    assert.ok(JSON.stringify(listed).includes(created.value.sessionId), JSON.stringify(listed));
    await assert.rejects(tabA.startPageFreddie(gmHost, { ui: true }), { name: 'FreddieBusyError', reason: 'moved', message: /moved to another tab on the sandbox "default".*to take it back/ });
    const back = await tabA.startPageFreddie(gmHost, { ui: true, takeover: true });
    assert.notEqual(back, a);
    assert.deepEqual(seen, { a: ['here', 'moved', 'asking', 'here'], b: ['busy', 'asking', 'here', 'moved'] });
    const states = (list) => list.map(([message]) => message.state);
    assert.deepEqual({ a: states(told.a), b: states(told.b) }, { a: ['none', 'here', 'moved', 'asking', 'here'], b: ['none', 'busy', 'asking', 'here', 'moved'] });
    assert.ok([...told.a, ...told.b].every(([message, origin]) => message.ns === 'freddie-tunnel' && message.kind === 'owner' && message.sandbox === 'default' && origin === '*'));
    assert.deepEqual(told.b.map(([message]) => Boolean(message.message)), [false, true, false, false, true]);
    assert.match(told.b.at(-1)[0].message, /moved to another tab on the sandbox "default".*to take it back/);
    assert.match(told.b[1][0].message, /already open in another tab/);
    assert.ok(JSON.stringify(await call(back, 'session.list', {})).includes(created.value.sessionId));
    await back.dispose();
  } finally {
    delete globalThis.THEBIRD_GM;
    await stub.close();
  }
});

test('a tab that loses Freddie fails the tunnel requests it is still serving, so the UI reconnects at once', async () => {
  const { listenFreddieTunnel } = await import('../web/freddie-page.js?tab=tunnel');
  const sent = [];
  const parent = { postMessage: (message) => sent.push(message) };
  const target = Object.assign(new EventTarget(), { parent });
  const stream = new ReadableStream({ start: (controller) => controller.enqueue(new TextEncoder().encode('event: hello\n\n')) });
  const tunnel = listenFreddieTunnel({ target, start: async () => ({ fetch: async () => new Response(stream, { headers: { 'content-type': 'text/event-stream' } }) }) });
  target.dispatchEvent(Object.assign(new Event('message'), { source: parent, origin: 'null', data: { ns: 'freddie-tunnel', kind: 'request', id: 'r1', method: 'GET', path: '/api/events.mux', headers: [], body: null } }));
  while (!sent.some((message) => message.kind === 'chunk')) await new Promise((done) => setTimeout(done, 5));
  tunnel.drop('Freddie moved to another tab');
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual(sent.map((message) => message.kind), ['head', 'chunk', 'fail']);
  assert.deepEqual(sent.at(-1), { ns: 'freddie-tunnel', id: 'r1', kind: 'fail', message: 'Freddie moved to another tab' });
});

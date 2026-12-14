import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps, createSessionStore } from 'gm-lib';
import { requestView, startProviderServer } from 'gm-lib/testing';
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

const workspaceHost = (root) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return { workspace: '/workspace', fsOp: (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) }), bash: async () => ({ ok: true, exitCode: 0, output: '' }) };
};

const boot = (host, opfs, stub) => start({
  desktop: async () => ({ interfaces: [] }),
  host,
  gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }),
  store: fakeStore(opfs),
  ui: true,
});

const turn = async (freddie, sessionId, text, done) => {
  const mux = await freddie.fetch(new Request(`${BASE}/api/events.mux`));
  const reader = mux.body.getReader();
  const decoder = new TextDecoder();
  const prompted = await call(freddie, 'session.prompt', { sessionId, content: [{ type: 'text', text }] });
  assert.equal(prompted.ok, true, JSON.stringify(prompted));
  let seen = '';
  while (!done.test(seen)) {
    const chunk = await reader.read();
    if (chunk.done) break;
    seen += decoder.decode(chunk.value, { stream: true });
  }
  await reader.cancel();
  assert.match(seen, done);
};

const usage = { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 };

test('a Freddie session is written into the gm session store under the same id, and a gm session is listed, opened and continued by Freddie into the same record', async () => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-gm-sessions-'));
  const host = workspaceHost(root);
  const gm = createSessionStore(host);
  const stub = await startProviderServer((_request, index) => {
    if (index === 0) return { usage, text: 'writing', tools: [{ name: 'write', args: { file_path: 'shared.txt', content: 'S' } }] };
    if (index === 1) return { usage, text: 'freddie answer' };
    return { usage, text: 'freddie continued the gm session' };
  });
  const opfs = fakeDirectory();
  const freddie = await boot(host, opfs, stub);
  try {
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const created = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId: workspace.value.workspace?.id ?? workspace.value.id });
    assert.equal(created.ok, true, JSON.stringify(created));
    const mine = created.value.sessionId;
    await turn(freddie, mine, 'write shared.txt', /freddie answer/);
    await call(freddie, 'session.list', {});
    await new Promise((resolve) => setTimeout(resolve, 300));
    const record = await gm.load(mine);
    assert.ok(record, 'the Freddie session is in the gm store under its own id');
    assert.deepEqual(record.messages.map((message) => message.role), ['user', 'assistant', 'tool', 'assistant']);
    assert.equal(record.messages[0].content, 'write shared.txt');
    assert.deepEqual(record.messages[1].toolCalls.map((entry) => [entry.name, entry.input.file_path]), [['write', 'shared.txt']]);
    assert.equal(record.messages[2].name, 'write');
    assert.equal(record.messages[2].isError, false);
    assert.equal(record.messages[3].text, 'freddie answer');
    assert.ok((await gm.list()).some((entry) => entry.id === mine && entry.turns === 1), 'the gm session list shows it');

    const theirs = 'session_00000000-0000-4000-8000-0000000000aa';
    await gm.save({ id: theirs, model: 'gm/model', title: 'from the terminal', messages: [
      { role: 'user', content: 'what is 2+2' },
      { role: 'assistant', text: 'checking', toolCalls: [{ id: 'call_gm_1', name: 'run_code', input: { body: 'return 4' } }], reasoning: 'think' },
      { role: 'tool', id: 'call_gm_1', name: 'run_code', content: '4', isError: false },
      { role: 'assistant', text: 'four', toolCalls: [] },
    ] });
    const listed = await call(freddie, 'session.list', {});
    assert.ok(JSON.stringify(listed.value).includes(theirs), 'Freddie lists the gm session');
    const history = await call(freddie, 'session.history', { sessionId: theirs });
    assert.equal(history.ok, true, JSON.stringify(history));
    assert.match(JSON.stringify(history.value), /what is 2\+2/);
    assert.match(JSON.stringify(history.value), /four/);
    await turn(freddie, theirs, 'and 3+3', /freddie continued the gm session/);
    await call(freddie, 'session.list', {});
    await new Promise((resolve) => setTimeout(resolve, 300));
    const continued = await gm.load(theirs);
    assert.deepEqual(continued.messages.map((message) => message.role), ['user', 'assistant', 'tool', 'assistant', 'user', 'assistant']);
    assert.equal(continued.messages[1].reasoning, 'think');
    assert.equal(continued.messages[4].content, 'and 3+3');
    assert.equal(continued.messages[5].text, 'freddie continued the gm session');
    assert.equal(continued.title, 'from the terminal');
    const sent = requestView(stub.requests.at(-1)).messages.map((message) => message.text);
    assert.ok(sent.includes('what is 2+2') && sent.includes('four') && sent.includes('and 3+3'), 'the model received the gm history');
    assert.equal(existsSync(join(root, '.gm', 'sessions', `${theirs}.json`)), true);
    assert.equal(JSON.parse(readFileSync(join(root, '.gm', 'sessions', `${theirs}.json`), 'utf8')).id, theirs);

    await gm.save({ ...continued, messages: [...continued.messages, { role: 'user', content: 'gm typed meanwhile' }, { role: 'assistant', text: 'gm meanwhile answer', toolCalls: [] }] });
    await turn(freddie, theirs, 'freddie again', /freddie continued the gm session/);
    await call(freddie, 'session.list', {});
    await new Promise((resolve) => setTimeout(resolve, 300));
    const guarded = await gm.load(theirs);
    assert.deepEqual(guarded.messages.map((message) => message.text ?? message.content).slice(-2), ['gm typed meanwhile', 'gm meanwhile answer'], 'a live Freddie log that is behind the gm record never overwrites it');
    const aside = 'session_00000000-0000-4000-8000-0000000000bb';
    await gm.save({ id: aside, model: 'gm/model', messages: [{ role: 'user', content: 'terminal first' }, { role: 'assistant', text: 'terminal reply', toolCalls: [] }] });
    await freddie.dispose();
    const reopened = await boot(host, opfs, stub);
    try {
      assert.ok(JSON.stringify((await call(reopened, 'session.list', {})).value).includes(aside), 'a gm session written while Freddie was closed is listed after the reboot');
      const settled = await call(reopened, 'session.history', { sessionId: theirs });
      assert.match(JSON.stringify(settled.value), /freddie continued the gm session/, 'the imported and continued log reloads from the page store');
      const before = await gm.load(mine);
      await gm.save({ ...before, messages: [...before.messages, { role: 'user', content: 'gm follow-up' }, { role: 'assistant', text: 'gm answer', toolCalls: [] }] });
      const again = await call(reopened, 'session.history', { sessionId: mine });
      assert.equal(again.ok, true, JSON.stringify(again));
      assert.match(JSON.stringify(again.value), /gm answer/, 'a gm continuation of a Freddie session reaches Freddie when the session is reopened');
    } finally {
      await reopened.dispose();
    }
  } finally {
    await stub.close();
  }
});

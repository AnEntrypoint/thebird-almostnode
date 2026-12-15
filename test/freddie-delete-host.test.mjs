import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps, createSessionStore } from 'gm-lib';
import { startProviderServer } from 'gm-lib/testing';
import { fakeDirectory, fakeStore } from './support/fake-opfs.mjs';
import { start } from '../web/vendor/freddie/host.js';

const BASE = 'http://freddie.internal';
const usage = { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 };

const call = async (freddie, method, payload) => {
  const rpcId = crypto.randomUUID();
  const response = await freddie.fetch(new Request(BASE + '/api/' + method, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId, method, payload }),
  }));
  const text = await response.text();
  try { return JSON.parse(text).result; } catch { throw new Error(method + ': ' + response.status + ' ' + text); }
};

const workspaceHost = (root) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return { workspace: '/workspace', fsOp: (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) }), bash: async () => ({ ok: true, exitCode: 0, output: '' }) };
};

const boot = (host, opfs, stub) => start({
  host,
  gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }),
  store: fakeStore(opfs),
  ui: true,
});

const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join(''));
const firstUserOf = (body) => textOf(body.messages.find((message) => message.role === 'user')?.content);
const roundsOf = (body) => body.messages.filter((message) => message.role === 'assistant' && message.tool_calls?.length).length;
const sessionIds = async (freddie) => (await call(freddie, 'session.list', {})).value.items.map((item) => item.sessionId);
const logFiles = async (opfs) => {
  const dir = await opfs.getDirectoryHandle('sessions').catch(() => undefined);
  const names = [];
  if (dir) for await (const name of dir.keys()) names.push(name);
  return names;
};
const settled = async (freddie, id) => freddie.ctx.get('agents').get(id).whenIdle();

const ROOT_PLAN = [
  { tools: [{ name: 'start', args: { name: 'proj-a', dir: '/workspace/del-a' } }, { name: 'start', args: { name: 'proj-b', dir: '/workspace/del-b' } }] },
  { tools: [{ name: 'instruct', args: { name: 'proj-a', prompt: 'PEER-A report back' } }, { name: 'instruct', args: { name: 'proj-b', prompt: 'PEER-B report back' } }] },
  { text: 'root done' },
];

const script = (body) => {
  if (!Array.isArray(body.tools) || body.tools.length === 0) return { usage, text: 'Title' };
  const first = firstUserOf(body);
  const done = roundsOf(body);
  if (/^ROOT-/.test(first)) return { usage, ...ROOT_PLAN[Math.min(done, 2)] };
  if (/^PEER-A/.test(first) && done === 0) return { usage, tools: [{ name: 'subagent', args: { description: 'audit styles', prompt: 'SUB audit the stylesheet', run_in_background: false } }] };
  if (/^SUB/.test(first)) return { usage, text: 'sub finished' };
  if (/^PEER-/.test(first)) return { usage, text: 'peer finished' };
  return { usage, text: 'plain reply' };
};

test('deleting a page-host session removes its OPFS log and its gm record, and neither a rescan nor a reboot brings it back', async () => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-delete-'));
  const host = workspaceHost(root);
  const gm = createSessionStore(host);
  const stub = await startProviderServer(() => ({ usage, text: 'kept answer' }));
  const opfs = fakeDirectory();
  const freddie = await boot(host, opfs, stub);
  let mine;
  let other;
  const theirs = 'session_00000000-0000-4000-8000-0000000000dd';
  try {
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const make = async (text) => {
      const created = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId });
      assert.equal(created.ok, true, JSON.stringify(created));
      assert.equal((await call(freddie, 'session.prompt', { sessionId: created.value.sessionId, content: [{ type: 'text', text }] })).ok, true);
      await settled(freddie, created.value.sessionId);
      return created.value.sessionId;
    };
    mine = await make('first');
    other = await make('second');
    await call(freddie, 'session.list', {});
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.ok(await gm.load(mine), 'the Freddie session is mirrored into the gm store');
    await gm.save({ id: theirs, model: 'gm/model', title: 'from the terminal', messages: [{ role: 'user', content: 'terminal only' }, { role: 'assistant', text: 'terminal reply', toolCalls: [] }] });
    assert.ok((await sessionIds(freddie)).includes(theirs), 'Freddie lists the gm-only session');
    assert.equal((await logFiles(opfs)).length, 2);

    const running = await call(freddie, 'session.delete', { sessionId: 'no-such-session' });
    assert.equal(running.ok, false);
    assert.equal(running.error.code, 'session-not-found');

    const removed = await call(freddie, 'session.delete', { sessionId: mine });
    assert.equal(removed.ok, true, JSON.stringify(removed));
    assert.deepEqual(removed.value.deletedSessionIds, [mine]);
    const gmOnly = await call(freddie, 'session.delete', { sessionId: theirs });
    assert.equal(gmOnly.ok, true, JSON.stringify(gmOnly));

    const afterDelete = await sessionIds(freddie);
    assert.equal(afterDelete.includes(mine) || afterDelete.includes(theirs), false, 'session.list drops both');
    assert.ok(afterDelete.includes(other), 'the other session stays');
    assert.equal((await logFiles(opfs)).length, 1, 'only the surviving OPFS log is left');
    assert.equal(await gm.load(mine), null, 'the mirrored gm record is gone');
    assert.equal(await gm.load(theirs), null, 'the terminal gm record is gone');
    assert.equal(existsSync(join(root, '.gm', 'sessions', theirs + '.json')), false);
    assert.equal((await call(freddie, 'session.history', { sessionId: mine })).ok, false, 'a deleted session has no history');
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(await gm.load(mine), null, 'no late mirror write resurrects the gm record');
  } finally {
    await freddie.dispose();
  }
  const second = await boot(host, opfs, stub);
  try {
    const ids = await sessionIds(second);
    assert.equal(ids.includes(mine) || ids.includes(theirs), false, 'a second boot over the same OPFS folder and gm store lists neither');
    assert.ok(ids.includes(other));
    await call(second, 'session.list', {});
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(await gm.load(mine), null, 'the boot backfill does not mirror the deleted session back');
    assert.deepEqual((await gm.list()).map((entry) => entry.id).sort(), [other].sort());
  } finally {
    await second.dispose();
    await stub.close();
  }
});

test('deleting a superagent peer removes it with its subagent, and the root keeps its other peer across a reboot', async () => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-delete-peers-'));
  for (const folder of ['del-a', 'del-b']) {
    mkdirSync(join(root, folder), { recursive: true });
    writeFileSync(join(root, folder, 'AGENTS.md'), '# project\n');
  }
  const host = workspaceHost(root);
  const stub = await startProviderServer((body) => script(body));
  const opfs = fakeDirectory();
  const freddie = await boot(host, opfs, stub);
  let rootId;
  let peerA;
  let peerB;
  let kids;
  try {
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const created = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId, agentPreset: 'superagent' });
    rootId = created.value.sessionId;
    assert.equal((await call(freddie, 'session.prompt', { sessionId: rootId, content: [{ type: 'text', text: 'ROOT-X open both projects' }] })).ok, true);
    await settled(freddie, rootId);
    const sessions = freddie.ctx.get('sessions');
    const peers = sessions.list().filter((session) => session.header.parentSession === rootId);
    assert.equal(peers.length, 2);
    for (const peer of peers) await settled(freddie, peer.id);
    peerA = peers.find((peer) => peer.header.cwd === '/workspace/del-a').id;
    peerB = peers.find((peer) => peer.header.cwd === '/workspace/del-b').id;
    await new Promise((resolve) => setTimeout(resolve, 300));
    kids = (await call(freddie, 'session.list', {})).value.items.filter((item) => item.parentSessionId === peerA).map((item) => item.sessionId);
    assert.equal(kids.length, 1, 'peer A owns one subagent session');

    const refused = await call(freddie, 'session.delete', { sessionId: peerA });
    assert.equal(refused.ok, false);
    assert.equal(refused.error.code, 'session-has-children');
    assert.equal(refused.error.details.childCount, 1);
    const removed = await call(freddie, 'session.delete', { sessionId: peerA, cascade: true });
    assert.equal(removed.ok, true, JSON.stringify(removed));
    assert.deepEqual(removed.value.deletedSessionIds, [...kids, peerA]);
    const ids = await sessionIds(freddie);
    assert.equal([peerA, ...kids].some((id) => ids.includes(id)), false);
    assert.ok(ids.includes(peerB) && ids.includes(rootId));
  } finally {
    await freddie.dispose();
  }
  const second = await boot(host, opfs, stub);
  try {
    const ids = await sessionIds(second);
    assert.equal([peerA, ...kids].some((id) => ids.includes(id)), false, 'the deleted peer is not back after a reboot');
    assert.ok(ids.includes(peerB) && ids.includes(rootId));
    const removed = await call(second, 'session.delete', { sessionId: rootId, cascade: true });
    assert.equal(removed.ok, true, JSON.stringify(removed));
    assert.deepEqual(removed.value.deletedSessionIds, [peerB, rootId]);
    const left = await sessionIds(second);
    assert.equal([rootId, peerB].some((id) => left.includes(id)), false);
  } finally {
    await second.dispose();
    await stub.close();
  }
});

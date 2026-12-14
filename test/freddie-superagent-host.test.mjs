import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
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
  const text = await response.text(); try { return JSON.parse(text).result; } catch { throw new Error(`${method}: ${response.status} ${text}`); }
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

const usage = { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 };
const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join(''));
const firstUserOf = (body) => textOf(body.messages.find((message) => message.role === 'user')?.content);
const roundsOf = (body) => body.messages.filter((message) => message.role === 'assistant' && message.tool_calls?.length).length;

const ROOT_PLAN = (root) => [
  { tools: [{ name: 'list_projects', args: {} }] },
  { tools: [{ name: 'start', args: { name: 'proj-a', dir: `/workspace/${root}-a` } }, { name: 'start', args: { name: 'proj-b', dir: `/workspace/${root}-b` } }] },
  { tools: [{ name: 'instruct', args: { name: 'proj-a', prompt: `PEER-A ${root}: report back` } }, { name: 'instruct', args: { name: 'proj-b', prompt: `PEER-B ${root}: report back` } }] },
  { tools: [{ name: 'status', args: {} }] },
  { text: `${root} done` },
];

const script = (body) => {
  if (!Array.isArray(body.tools) || body.tools.length === 0) return { usage, text: 'Title' };
  const first = firstUserOf(body);
  const done = roundsOf(body);
  if (/^ROOT-([A-Z])/.test(first)) return { usage, ...ROOT_PLAN(first[5].toLowerCase())[Math.min(done, 4)] };
  if (/^PEER-A/.test(first) && done === 0) return { usage, tools: [{ name: 'subagent', args: { description: 'audit styles', prompt: 'SUB audit the stylesheet', run_in_background: false } }] };
  if (/^SUB/.test(first)) return { usage, text: 'sub finished' };
  if (/^PEER-/.test(first)) return { usage, text: `${first.slice(0, 6)} finished` };
  return { usage, text: 'plain reply' };
};

const settled = async (agents, id) => {
  const agent = agents.get(id);
  await agent.whenIdle();
  return agent;
};

test('the page host composes a roster: the standard preset carries the page tools and the superagent preset the seven dispatch tools', async () => {
  const stub = await startProviderServer((body) => script(body));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-superagent-'));
  for (const folder of ['a-a', 'a-b', 'b-a', 'b-b']) {
    mkdirSync(join(dir, folder), { recursive: true });
    writeFileSync(join(dir, folder, 'AGENTS.md'), '# project\n');
  }
  const freddie = await boot(fakeStore(fakeDirectory()), stub, dir);
  try {
    const presets = await call(freddie, 'agentPreset.list', {});
    assert.equal(presets.ok, true, JSON.stringify(presets));
    assert.deepEqual(presets.value.presets.map((preset) => [preset.id, preset.broken]), [['standard', undefined], ['superagent', undefined]]);
    assert.equal(presets.value.presets.find((preset) => preset.isDefault).id, 'standard');
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;

    const plain = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId });
    assert.equal(plain.ok, true, JSON.stringify(plain));
    assert.equal(plain.value.agentPreset, 'standard');
    assert.equal((await call(freddie, 'session.prompt', { sessionId: plain.value.sessionId, content: [{ type: 'text', text: 'hello' }] })).ok, true);
    await settled(freddie.ctx.get('agents'), plain.value.sessionId);
    const plainView = requestView(stub.requests.find((request) => firstUserOf(request.body) === 'hello' && request.body.tools?.length));
    assert.deepEqual(plainView.tools.sort(), ['bash', 'edit', 'interrupt_agent', 'job_kill', 'job_list', 'job_output', 'list_agents', 'read', 'read_image', 'send_message', 'subagent', 'write']);

    const root = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId, agentPreset: 'superagent' });
    assert.equal(root.ok, true, JSON.stringify(root));
    assert.equal(root.value.agentPreset, 'superagent');
    assert.equal((await call(freddie, 'session.prompt', { sessionId: root.value.sessionId, content: [{ type: 'text', text: 'ROOT-A open both projects' }] })).ok, true);
    const agents = freddie.ctx.get('agents');
    await settled(agents, root.value.sessionId);
    const rootView = requestView(stub.requests.find((request) => firstUserOf(request.body).startsWith('ROOT-A') && request.body.tools?.length));
    assert.deepEqual(rootView.tools.sort(), ['cycle', 'instruct', 'journal', 'list_projects', 'start', 'status', 'stop']);
    const rootSystem = rootView.messages[0].text;
    assert.match(rootSystem, /superagent root dispatcher/);
    assert.doesNotMatch(rootSystem, /\bbash\b/i);

    const sessions = freddie.ctx.get('sessions');
    const peers = sessions.list().filter((session) => session.header.parentSession === root.value.sessionId);
    assert.equal(peers.length, 2);
    for (const peer of peers) await settled(agents, peer.id);
    const rootAgent = agents.get(root.value.sessionId);
    const finished = rootAgent.session.events.findLast((event) => event.type === 'assistant/message');
    assert.match(textOf(finished.data.message.content), /a done/);
    const peerPrompts = stub.requests.map((request) => firstUserOf(request.body)).filter((text) => text.startsWith('PEER-'));
    assert.ok(peerPrompts.some((text) => text.startsWith('PEER-A a')));
    assert.ok(peerPrompts.some((text) => text.startsWith('PEER-B a')));
    const subagents = freddie.ctx.get('subagents');
    const peerA = peers.find((peer) => peer.header.cwd === '/workspace/a-a');
    const children = await subagents.listChildren(peerA.id, new AbortController().signal);
    assert.equal(children.length, 1);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

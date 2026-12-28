import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createEventHub, createFsOps } from 'gm-lib';
import { requestView, startProviderServer } from 'gm-lib/testing';
import { fakeDirectory, fakeStore } from './support/fake-opfs.mjs';
import { start } from '../web/vendor/freddie/host.js';
import { uiRoster } from '../web/freddie/roster.js';
import manifest from '../web/vendor/freddie/manifest.json' with { type: 'json' };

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

const hostOf = (root, events) => {
  const host = { fsOp: rooted(root), home: '/workspace', bash: async () => ({ ok: true, exitCode: 0, output: '' }) };
  if (events) host.eventHub = createEventHub({ host, openSession: async () => { throw new Error('no session'); }, settings: undefined });
  return host;
};

const boot = (store, stub, root, { events = false } = {}) => start({
  host: hostOf(root, events),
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

const DUP_PLAN = [
  { tools: [{ name: 'start', args: { name: 'one', dir: '/workspace/dup' } }] },
  { tools: [{ name: 'start', args: { name: 'two', dir: '/workspace/dup' } }] },
  { text: 'dup done' },
];

const NEW_PLAN = [
  { tools: [{ name: 'start', args: { name: 'fresh', dir: '/workspace/tst/midi-adapter' } }] },
  { tools: [{ name: 'start', args: { name: 'outside', dir: '/elsewhere/project' } }] },
  { tools: [{ name: 'Bash', args: { command: 'mkdir -p x' } }] },
  { tools: [{ name: 'start', args: { name: 'My Project', dir: '/workspace/tst' } }, { name: 'instruct', args: { name: 'ghost', prompt: 'hi' } }, { name: 'start', args: { name: 'fresh', dir: '/workspace/tst/other' } }] },
  { text: 'new done' },
];

const CYCLE_PLAN = [
  { tools: [{ name: 'cycle', args: {} }] },
  { text: 'cycled' },
];

const STD_TOOLS = [
  { name: 'send_message', args: { subagent_id: 'ghost', message: 'hello' } },
  { name: 'send_message', args: { subagent_id: 'ghost', message: '   ' } },
  { name: 'interrupt_agent', args: { agent_id: 'ghost' } },
  { name: 'subagent', args: { description: 'empty', prompt: '  ' } },
];

const script = (body) => {
  if (!Array.isArray(body.tools) || body.tools.length === 0) return { usage, text: 'Title' };
  if (/^ROOT-CYCLE/.test(firstUserOf(body))) return { usage, ...CYCLE_PLAN[Math.min(roundsOf(body), 1)] };
  const first = firstUserOf(body);
  if (/^STD-TOOLS/.test(first)) return roundsOf(body) === 0 ? { usage, tools: STD_TOOLS } : { usage, text: 'std done' };
  if (/^ROOT-NEW/.test(first)) return { usage, ...NEW_PLAN[Math.min(roundsOf(body), 4)] };
  const done = roundsOf(body);
  if (/^ROOT-DUP/.test(first)) return { usage, ...DUP_PLAN[Math.min(done, 2)] };
  if (/^ROOT-([A-Z])/.test(first)) return { usage, ...ROOT_PLAN(first[5].toLowerCase())[Math.min(done, 4)] };
  if (/^PEER-A/.test(first) && done === 0) return { usage, tools: [{ name: 'subagent', args: { description: 'audit styles', prompt: 'SUB audit the stylesheet', run_in_background: false } }] };
  if (/^SWEEP/.test(first)) return done < 8 ? { usage, tools: [{ name: 'subagent', args: { description: `sweep ${done}`, prompt: `CHILD-SWEEP ${done}` } }] } : { usage, text: 'swept' };
  if (/^CHILD-SWEEP/.test(first)) return { usage, text: 'child swept' };
  if (/^SUB/.test(first)) return { usage, text: 'sub finished' };
  if (/^PEER-/.test(first)) return { usage, text: `${first.slice(0, 6)} finished` };
  return { usage, text: 'plain reply' };
};

const ROW_TOOLS = { '@freddie/freddie-tool-ask-user': 'ask_user_question', '@freddie/freddie-plan-mode': 'exit_plan_mode', '@freddie/freddie-tool-todo': 'todo_write' };

const settled = async (agents, id) => {
  const agent = agents.get(id);
  await agent.whenIdle();
  return agent;
};

test('the page host composes a roster: the standard preset carries the page tools and the superagent preset the eight dispatch tools', async () => {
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
    const boundedHost = typeof freddie.ctx.get('subagents').retire === 'function';
    const rowTools = Object.entries(ROW_TOOLS).filter(([name]) => manifest.presetRows.includes(name)).map(([, tool]) => tool);
    assert.deepEqual(plainView.tools.sort(), ['bash', ...boundedHost ? ['close_agent'] : [], 'edit', 'interrupt_agent', 'job_kill', 'job_list', 'job_output', 'list_agents', 'read', 'send_message', 'subagent', 'write', ...rowTools].sort());

    const root = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId, agentPreset: 'superagent' });
    assert.equal(root.ok, true, JSON.stringify(root));
    assert.equal(root.value.agentPreset, 'superagent');
    assert.equal((await call(freddie, 'session.prompt', { sessionId: root.value.sessionId, content: [{ type: 'text', text: 'ROOT-A open both projects' }] })).ok, true);
    const agents = freddie.ctx.get('agents');
    await settled(agents, root.value.sessionId);
    const rootView = requestView(stub.requests.find((request) => firstUserOf(request.body).startsWith('ROOT-A') && request.body.tools?.length));
    assert.deepEqual(rootView.tools.sort(), ['cycle', 'instruct', 'journal', 'list_conversations', 'list_projects', 'start', 'status', 'stop']);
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
    const statusResult = rootAgent.session.events.filter((event) => event.type === 'tool/result').map((event) => event.data.message.content[0].content[0].text).findLast((text) => text.includes('"lastTurn"'));
    assert.match(statusResult, /"text": "PEER-[AB] finished"/);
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

test('the standard preset leaves open subagents unlimited and never closes an idle one', () => {
  const rows = uiRoster({ provider: 'stub', model: 'stub', baseUrl: 'http://stub.invalid' });
  const presets = rows.find((row) => row.id === 'presets').config.presets;
  const row = presets.find((preset) => preset.id === 'standard').plugins.find((entry) => entry.id === 'tool-subagent');
  assert.equal(row.config.backgroundMode, 'continuable');
  assert.equal(row.config.maxChildren, 0);
  assert.equal(row.config.idleRetireMs, 0);
});

test('a standard session starts every subagent it asks for and can still close one', async (t) => {
  const stub = await startProviderServer((body) => script(body));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-subagent-bounds-'));
  const freddie = await boot(fakeStore(fakeDirectory()), stub, dir);
  try {
    const subagents = freddie.ctx.get('subagents');
    if (typeof subagents.retire !== 'function') return t.skip('the vendored freddie host predates open-subagent bounds; re-vendor to run this');
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const session = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId });
    assert.equal((await call(freddie, 'session.prompt', { sessionId: session.value.sessionId, content: [{ type: 'text', text: 'SWEEP every area' }] })).ok, true);
    const agents = freddie.ctx.get('agents');
    const parent = await settled(agents, session.value.sessionId);
    const results = parent.session.events.filter((event) => event.type === 'tool/result').map((event) => JSON.stringify(event.data));
    assert.equal(results.filter((text) => text.includes('started subagent')).length, 8, results.join('\n'));
    assert.equal(results.filter((text) => text.includes('subagents are already open')).length, 0, results.join('\n'));
    const signal = new AbortController().signal;
    const open = (await subagents.listChildren(parent.id, signal)).filter((child) => !child.retired);
    assert.equal(open.length, 8);
    await subagents.retire(parent, open[0].id, { signal });
    const after = await subagents.listChildren(parent.id, signal);
    assert.deepEqual(after.filter((child) => child.retired).map((child) => child.id), [open[0].id]);
    assert.equal(after.length, 8);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a superagent root cannot start a second peer on a folder that already has one', async (t) => {
  const stub = await startProviderServer((body) => script(body));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-superagent-dup-'));
  mkdirSync(join(dir, 'dup'), { recursive: true });
  writeFileSync(join(dir, 'dup', 'AGENTS.md'), '# project\n');
  const freddie = await boot(fakeStore(fakeDirectory()), stub, dir);
  try {
    if (typeof freddie.ctx.get('subagents').retire !== 'function') return t.skip('the vendored freddie host predates the one-peer-per-folder rule; re-vendor to run this');
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const root = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId, agentPreset: 'superagent' });
    assert.equal((await call(freddie, 'session.prompt', { sessionId: root.value.sessionId, content: [{ type: 'text', text: 'ROOT-DUP open the project twice' }] })).ok, true);
    const agents = freddie.ctx.get('agents');
    const rootAgent = await settled(agents, root.value.sessionId);
    const results = rootAgent.session.events.filter((event) => event.type === 'tool/result').map((event) => JSON.stringify(event.data));
    assert.match(results[0], /registered peer one/);
    assert.match(results[1], /peer one already works in .*dup; instruct it instead of starting another/);
    const peers = freddie.ctx.get('sessions').list().filter((session) => session.header.parentSession === root.value.sessionId);
    assert.equal(peers.length, 1);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a superagent root reads a populated cycle through the page file system: gate tickets, specs, queues, decisions and honest host figures', async () => {
  const stub = await startProviderServer((body) => script(body));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-superagent-cycle-'));
  mkdirSync(join(dir, 'specs', 'queue'), { recursive: true });
  mkdirSync(join(dir, '.gm', 'gate', 'tickets'), { recursive: true });
  writeFileSync(join(dir, 'specs', 'alpha.md'), '# alpha\n');
  writeFileSync(join(dir, 'specs', 'beta.md'), '# beta\n');
  writeFileSync(join(dir, 'specs', 'decisions.md'), '# decisions\n- D1 keep the gate\n- D2 drop the poll\nnot a decision\n');
  writeFileSync(join(dir, 'specs', 'queue', 'proj-a.md'), '1. first\n2. second\nnotes\n3. third\n');
  writeFileSync(join(dir, '.gm', 'gate', 'tickets', 'a.json'), JSON.stringify({ id: 'a', label: 'build', status: 'running', createdAt: '2026-01-01T00:00:00Z' }));
  writeFileSync(join(dir, '.gm', 'gate', 'tickets', 'b.json'), JSON.stringify({ id: 'b', label: 'test', status: 'queued', createdAt: '2026-01-01T00:01:00Z' }));
  writeFileSync(join(dir, '.gm', 'gate', 'tickets', 'c.json'), '{ half written');
  writeFileSync(join(dir, '.gm', 'gate', 'history.jsonl'), `${JSON.stringify({ id: 'h1', label: 'lint', status: 'done', exitCode: 0 })}\n`);
  const freddie = await boot(fakeStore(fakeDirectory()), stub, dir);
  try {
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const root = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId, agentPreset: 'superagent' });
    assert.equal((await call(freddie, 'session.prompt', { sessionId: root.value.sessionId, content: [{ type: 'text', text: 'ROOT-CYCLE read the state' }] })).ok, true);
    const rootAgent = await settled(freddie.ctx.get('agents'), root.value.sessionId);
    const [result] = rootAgent.session.events.filter((event) => event.type === 'tool/result');
    const payload = JSON.parse(result.data.message.content[0].content[0].text);
    assert.deepEqual(payload.specs, ['alpha', 'beta', 'decisions']);
    assert.deepEqual(payload.queues, { 'proj-a': 3 });
    assert.deepEqual(payload.decisions, ['- D1 keep the gate', '- D2 drop the poll']);
    assert.equal(payload.gate.running, 1);
    assert.equal(payload.gate.queued, 1);
    assert.deepEqual(payload.gate.recent.map((ticket) => ticket.id), ['h1']);
    assert.equal(payload.host.runtime, 'node');
    assert.match(payload.host.build, /^[0-9a-f]{12}$/);
    assert.ok(payload.host.unmeasured.includes('swap') && payload.host.unmeasured.includes('orphans'));
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a superagent root reads cycle on a workspace with no specs folder and no gate as empty sections, not an ENOENT error', async () => {
  const stub = await startProviderServer((body) => script(body));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-superagent-empty-'));
  const freddie = await boot(fakeStore(fakeDirectory()), stub, dir);
  try {
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const root = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId, agentPreset: 'superagent' });
    assert.equal((await call(freddie, 'session.prompt', { sessionId: root.value.sessionId, content: [{ type: 'text', text: 'ROOT-CYCLE read the state' }] })).ok, true);
    const rootAgent = await settled(freddie.ctx.get('agents'), root.value.sessionId);
    const [result] = rootAgent.session.events.filter((event) => event.type === 'tool/result');
    const raw = result.data.message.content[0].content[0].text;
    assert.doesNotMatch(raw, /^Error/, raw);
    const payload = JSON.parse(raw);
    assert.deepEqual([payload.specs, payload.queues, payload.decisions, payload.gate.running], [[], {}, [], 0]);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a superagent root starts a peer in a folder that does not exist yet, refuses one outside its working folder, and learns its real tools from an unknown-tool error', async () => {
  const stub = await startProviderServer((body) => script(body));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-superagent-new-'));
  const freddie = await boot(fakeStore(fakeDirectory()), stub, dir);
  try {
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const root = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId, agentPreset: 'superagent' });
    assert.equal((await call(freddie, 'session.prompt', { sessionId: root.value.sessionId, content: [{ type: 'text', text: 'ROOT-NEW start a new project' }] })).ok, true);
    const rootAgent = await settled(freddie.ctx.get('agents'), root.value.sessionId);
    const results = rootAgent.session.events.filter((event) => event.type === 'tool/result').map((event) => JSON.stringify(event.data));
    assert.match(results[0], /registered peer fresh/);
    assert.equal(fs.statSync(join(dir, 'tst', 'midi-adapter')).isDirectory(), true);
    assert.match(results[1], /not a directory: \/elsewhere\/project/);
    assert.match(results[3], /lowercase letters, digits and dashes.*My Project; try my-project/);
    assert.match(results[4], /no peer named ghost; peers: fresh/);
    assert.match(results[5], /peer fresh already exists in .*midi-adapter; instruct it/);
    assert.match(results[2], /unknown tool \\+"Bash\\+": this chat can call: cycle, instruct, journal, list_conversations, list_projects, start, status, stop"/);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a superagent root keeps exactly its eight dispatch tools after it starts a peer, while the peer gets the events and schedule tools', async () => {
  const stub = await startProviderServer((body) => script(body));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-superagent-tools-'));
  const freddie = await boot(fakeStore(fakeDirectory()), stub, dir, { events: true });
  try {
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const root = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId, agentPreset: 'superagent' });
    assert.equal((await call(freddie, 'session.prompt', { sessionId: root.value.sessionId, content: [{ type: 'text', text: 'ROOT-NEW start a new project' }] })).ok, true);
    const agents = freddie.ctx.get('agents');
    const rootAgent = await settled(agents, root.value.sessionId);
    const tools = freddie.ctx.get('tools');
    assert.deepEqual([...tools.view(rootAgent).visible.keys()].sort(), ['cycle', 'instruct', 'journal', 'list_conversations', 'list_projects', 'start', 'status', 'stop']);
    const peer = agents.list().find((agent) => agent.id !== rootAgent.id);
    assert.ok(tools.view(peer).visible.has('events_on'));
    assert.ok(tools.view(peer).visible.has('schedule_add'));
    const subscribe = tools.view(peer).visible.get('events_on');
    await assert.rejects(subscribe.execute({ source: 'idle', after: '5m', action: { type: 'run_code', body: 'return 1' } }, { signal: new AbortController().signal, id: 'x' }), /no run_code verb/);
    assert.match(await subscribe.execute({ source: 'idle', after: '5m', action: { type: 'notify', message: 'hi' } }, { signal: new AbortController().signal, id: 'y' }), /"source":"idle"/);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('the subagent tools refuse an empty prompt or message and name list_agents when an id is unknown, instead of accepting the call', async () => {
  const stub = await startProviderServer((body) => script(body));
  const dir = mkdtempSync(join(tmpdir(), 'freddie-subagent-tools-'));
  const freddie = await boot(fakeStore(fakeDirectory()), stub, dir);
  try {
    const workspace = await call(freddie, 'workspace.create', { path: '/workspace' });
    const workspaceId = workspace.value.workspace?.id ?? workspace.value.id;
    const session = await call(freddie, 'session.create', { cwd: '/workspace', workspaceId });
    assert.equal((await call(freddie, 'session.prompt', { sessionId: session.value.sessionId, content: [{ type: 'text', text: 'STD-TOOLS go' }] })).ok, true);
    const agent = await settled(freddie.ctx.get('agents'), session.value.sessionId);
    const results = agent.session.events.filter((event) => event.type === 'tool/result').map((event) => JSON.stringify(event.data));
    assert.match(results[0], /subagent .{1,4}ghost.{1,4} is unavailable: it does not exist or cannot be resumed; list_agents/);
    assert.match(results[1], /message must not be empty/);
    assert.match(results[2], /no agent with id .{1,4}ghost.{1,4}; list_agents shows the ids you can interrupt/);
    assert.match(results[3], /prompt must not be empty/);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

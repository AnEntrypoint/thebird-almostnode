import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGmSession, createSourceRegistry, gmSettings, sourceInstructions } from 'gm-lib';
import { createGm, createNodeHost } from '../sdk/gm/index.js';
import { agentEvents, changesOf, createAgentEvents, createWakeQueue, outputTail, sourceDefinitions, terminalRunReporter } from '../web/agent-events.js';
import { createPageEventHub, startEventHub } from '../web/gm-host.js';
import { setSessionServers } from '../web/local-servers.js';
import { applyFeatureRequest } from '../web/features-bridge.js';
import { requestView, startProviderServer } from 'gm-lib/testing';

const SOURCES = ['terminal', 'files', 'servers', 'features', 'craft', 'birdman'];

const recorder = () => {
  const fired = [];
  return { fired, hub: { emit: async (source, event) => fired.push([source, event]) } };
};

const sandbox = (t) => {
  const root = mkdtempSync(join(tmpdir(), 'agent-events-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
};

const provider = (stub) => ({ apiKey: 'k', model: 'stub', baseUrl: stub.url });

const subscribeFiles = { tools: [{ name: 'events_on', args: { source: 'files', filter: { type: 'write', value: '/workspace/notes/' }, action: { type: 'prompt', prompt: 'read the note that changed' } } }] };

test('every host source is a registry definition with a type, a value and a runnable example, and the generated instructions list them all', () => {
  const definitions = sourceDefinitions();
  assert.deepEqual(definitions.map((definition) => definition.name), SOURCES);
  for (const definition of definitions) {
    assert.ok('type' in definition.fields && 'value' in definition.fields, `${definition.name} has type and value`);
    const call = /^events_on\((.*)\)$/.exec(definition.example);
    assert.ok(call, `${definition.name} example is an events_on call`);
    const wrapped = Function(`return (${call[1].replace(/^\{/, '{')})`)();
    assert.equal(wrapped.source, definition.name);
    assert.ok(definition.fields.type.description.split(', ').some((word) => word.endsWith(wrapped.filter.type)));
  }
  const instructions = sourceInstructions(createSourceRegistry(definitions));
  for (const name of SOURCES) assert.match(instructions, new RegExp(`- ${name}: .*Each event has a type and a value\\.`));
  assert.match(instructions, /terminal: .*Fields: type \(string: one of exit, output\); value \(number or string: exit: the exit code; output: /);
  assert.throws(() => sourceDefinitions(['wifi']), /unknown host event source "wifi"/);
});

test('events fired before a hub exists wait, then reach it in order; a typo in a source or type throws', async () => {
  const events = createAgentEvents();
  const { fired, hub } = recorder();
  events.emit('files', 'write', '/workspace/a.txt');
  events.emit('servers', 'listen', 8080, { tab: 'primary' });
  assert.equal(fired.length, 0);
  events.bind(hub);
  events.emit('craft', 'failed', 'wordcraft', { detail: 'HTTP 404' });
  assert.deepEqual(fired, [
    ['files', { type: 'write', value: '/workspace/a.txt' }],
    ['servers', { type: 'listen', value: 8080, tab: 'primary' }],
    ['craft', { type: 'failed', value: 'wordcraft', detail: 'HTTP 404' }],
  ]);
  assert.throws(() => events.emit('wifi', 'tab', 'x'), /unknown host event source "wifi"/);
  assert.throws(() => events.emit('files', 'rename', '/workspace/a'), /files has no type "rename"; types: write, remove/);
});

test('a hub that rejects an event reports it through onError and does not throw into the caller', async () => {
  const errors = [];
  const events = createAgentEvents({ onError: (error, source) => errors.push([source, error.message]) });
  events.bind({ emit: async () => { throw new Error('disk full'); } });
  events.emit('files', 'write', '/workspace/a.txt');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(errors, [['files', 'disk full']]);
});

test('a flush reports written and removed files under /workspace, and nothing for folders, session state, .git, .thebird or node_modules', () => {
  const pending = [
    { path: '/workspace/a.txt', op: 'write', dir: false },
    { path: '/workspace/notes', op: 'write', dir: true },
    { path: '/workspace/old.txt', op: 'delete', dir: false },
    { path: '/workspace/.gm/sessions/events.json', op: 'write', dir: false },
    { path: '/workspace/.git/index', op: 'write', dir: false },
    { path: '/workspace/.thebird/servers/x.js', op: 'write', dir: false },
    { path: '/workspace/app/node_modules/x/index.js', op: 'write', dir: false },
    { path: '/workspace/.thebird-eval-0.js', op: 'write', dir: false },
    { path: '/tmp/scratch.txt', op: 'write', dir: false },
    { path: '/.thebird/links.json', op: 'write', dir: false },
  ];
  assert.deepEqual(changesOf(pending), [{ type: 'write', path: '/workspace/a.txt' }, { type: 'remove', path: '/workspace/old.txt' }]);
  assert.equal(changesOf(Array.from({ length: 80 }, (_, index) => ({ path: `/workspace/f${index}`, op: 'write', dir: false }))).length, 50);
});

test('a finished terminal command fires exit and output; gm itself and empty output do not', () => {
  const { fired, hub } = recorder();
  const events = createAgentEvents();
  events.bind(hub);
  const report = terminalRunReporter(events, 'tab-1');
  report('ls /nope', { exitCode: 2, output: 'ls: cannot access\n' });
  report('true', { exitCode: 0, output: '' });
  report('gm --resume abc', { exitCode: 0, output: 'bye' });
  report(' gm', { exitCode: 0, output: 'bye' });
  report('echo gm', { exitCode: 0, output: 'gm\n' });
  assert.deepEqual(fired, [
    ['terminal', { type: 'exit', value: 2, command: 'ls /nope', tab: 'tab-1' }],
    ['terminal', { type: 'output', value: 'ls: cannot access\n', command: 'ls /nope', tab: 'tab-1' }],
    ['terminal', { type: 'exit', value: 0, command: 'true', tab: 'tab-1' }],
    ['terminal', { type: 'exit', value: 0, command: 'echo gm', tab: 'tab-1' }],
    ['terminal', { type: 'output', value: 'gm\n', command: 'echo gm', tab: 'tab-1' }],
  ]);
  assert.equal(outputTail('x'.repeat(5000)).length, 2000);
});

test('a server starting or stopping in a tab fires listen and close with the port as the value', () => {
  const { fired, hub } = recorder();
  agentEvents.bind(hub);
  setSessionServers('tab-9', [3000]);
  setSessionServers('tab-9', [3000, 3001]);
  setSessionServers('tab-9', [3001]);
  setSessionServers('tab-9', []);
  assert.deepEqual(fired.map(([source, event]) => [source, event.type, event.value, event.tab]), [
    ['servers', 'listen', 3000, 'tab-9'],
    ['servers', 'listen', 3001, 'tab-9'],
    ['servers', 'close', 3000, 'tab-9'],
    ['servers', 'close', 3001, 'tab-9'],
  ]);
});

test('feature requests that change a card fire a features event with the id; a list, or a request that throws, fires nothing', async () => {
  const { fired, hub } = recorder();
  agentEvents.bind(hub);
  const calls = [];
  globalThis.THEBIRD_FEATURES = {
    register: (id) => calls.push(['register', id]),
    update: (id) => { if (id === 'missing') throw new Error('no such feature'); },
    remove: () => {},
    list: () => [],
    clear: () => {},
  };
  try {
    await applyFeatureRequest({ version: 1, op: 'register', id: 'build', spec: {} });
    await applyFeatureRequest({ version: 1, op: 'update', id: 'build', patch: {} });
    await applyFeatureRequest({ version: 1, op: 'list' });
    await assert.rejects(applyFeatureRequest({ version: 1, op: 'update', id: 'missing', patch: {} }), /no such feature/);
    await applyFeatureRequest({ version: 1, op: 'clear' });
  } finally {
    delete globalThis.THEBIRD_FEATURES;
  }
  assert.deepEqual(fired, [
    ['features', { type: 'register', value: 'build' }],
    ['features', { type: 'update', value: 'build' }],
    ['features', { type: 'clear', value: '' }],
  ]);
});

test('queued wake prompts for one session run one gm --resume line and are all handed to the terminal at takeover', async () => {
  const lines = [];
  const queue = createWakeQueue((line) => lines.push(line));
  const first = queue.add('s-1', 'one');
  const second = queue.add('s-1', 'two');
  const latest = queue.add(null, 'three');
  assert.deepEqual(lines, ['gm --resume s-1', 'gm -c']);
  assert.equal(queue.has('s-1'), true);
  assert.equal(queue.has(null), true);
  assert.equal(queue.has('s-2'), false);
  const taken = queue.take('s-1');
  assert.deepEqual(taken.texts, ['one', 'two']);
  assert.equal(queue.has('s-1'), false);
  taken.settle();
  await Promise.all([first, second]);
  queue.take('latest').settle(new Error('did not open'));
  await assert.rejects(latest, /did not open/);
  assert.deepEqual(queue.take('s-1').texts, []);
});

test('the node host fires a file event for a write and a remove through the host, and not for session state', async (t) => {
  const root = sandbox(t);
  const host = createNodeHost({ root });
  const { fired, hub } = recorder();
  host.eventHub.emit = hub.emit;
  await host.fsOp({ op: 'write', path: '/workspace/notes/a.txt', content: 'x' });
  await host.fsOp({ op: 'write', path: '/workspace/.gm/sessions/s.json', content: '{}' });
  await host.fsOp({ op: 'rename', from: '/workspace/notes/a.txt', to: '/workspace/notes/b.txt' });
  await host.fsOp({ op: 'remove', path: '/workspace/notes/b.txt' });
  assert.deepEqual(fired.map(([source, event]) => [source, event.type, event.value]), [
    ['files', 'write', '/workspace/notes/a.txt'],
    ['files', 'remove', '/workspace/notes/a.txt'],
    ['files', 'write', '/workspace/notes/b.txt'],
    ['files', 'remove', '/workspace/notes/b.txt'],
  ]);
});

test('on the node host a file write wakes the saved session that subscribed with no session open, and the hub closes it again', async (t) => {
  const root = sandbox(t);
  const stub = await startProviderServer((_, index) => (index === 0 ? subscribeFiles : index === 1 ? { text: 'subscribed' } : { text: 'note read' }));
  t.after(() => stub.close());
  const host = createNodeHost({ root, provider: provider(stub) });
  t.after(() => host.eventHub.close());
  const gm = await createGm({ host, provider: provider(stub) });
  assert.equal(await gm.run('watch my notes'), 'subscribed');
  const id = gm.id;
  assert.ok(host.eventHub.registry.has('files') && !host.eventHub.registry.has('craft'));
  assert.ok(requestView(stub.requests[0]).tools.includes('events_on'));
  gm.close();
  assert.equal(host.eventHub.sessionOpen(id), false);
  await host.fsOp({ op: 'write', path: '/workspace/other/x.txt', content: 'no match' });
  await host.fsOp({ op: 'write', path: '/workspace/notes/a.txt', content: 'hello' });
  await host.eventHub.idle();
  assert.equal(stub.requests.length, 3);
  const last = requestView(stub.requests[2]).messages.filter((message) => message.role === 'user').at(-1).text;
  assert.match(last, /<scheduled-follow-up job="ev-[a-z0-9-]+" reason="event:files">\nread the note that changed\n<\/scheduled-follow-up>/);
  assert.equal(host.eventHub.sessionOpen(id), false);
  assert.match(readFileSync(join(root, '.gm', 'sessions', `${id}.json`), 'utf8'), /note read/);
});

test('the page hub hands a woken prompt to the terminal that resumes the session; with no free terminal it runs headless and closes', async (t) => {
  const root = sandbox(t);
  const stub = await startProviderServer((_, index) => (index === 0 ? { text: 'first' } : { text: `answer ${index + 1}` }));
  t.after(() => stub.close());
  const config = globalThis.THEBIRD_GM;
  globalThis.THEBIRD_GM = provider(stub);
  t.after(() => { globalThis.THEBIRD_GM = config; });
  const host = createNodeHost({ root });
  const seeded = await createGmSession({ host, settings: gmSettings(provider(stub)), interactive: false });
  await seeded.prompt('hello');
  const id = seeded.id;
  seeded.close();
  const resumed = [];
  let free = true;
  const terminals = { resume: (session, text) => (free ? (resumed.push([session, text]), Promise.resolve()) : null) };
  const hub = createPageEventHub(host, terminals);
  t.after(() => hub.close());
  assert.deepEqual(hub.registry.names().slice(-SOURCES.length), SOURCES);
  await hub.bus.on({ id: 'watch', source: 'files', session: id, action: { type: 'prompt', prompt: 'read it' } });
  assert.equal(hub.sessionOpen(id), false);
  assert.deepEqual(await hub.emit('files', { type: 'write', value: '/workspace/a.txt' }), ['watch']);
  await hub.idle();
  assert.equal(resumed.length, 1);
  assert.equal(resumed[0][0], id);
  assert.match(resumed[0][1], /<scheduled-follow-up job="watch" reason="event:files">\nread it\n<\/scheduled-follow-up>/);
  assert.equal(stub.requests.length, 1);
  free = false;
  await hub.emit('files', { type: 'write', value: '/workspace/b.txt' });
  await hub.idle();
  assert.equal(stub.requests.length, 2);
  assert.match(requestView(stub.requests[1]).messages.filter((message) => message.role === 'user').at(-1).text, /read it/);
  assert.equal(hub.sessionOpen(id), false);
  await assert.rejects(hub.emit('birdman-tab', { type: 'open' }), /unknown event source "birdman-tab"/);
});

test('the hub clock starts under a Web Lock, queued behind any other window of the site, so no two windows tick the same subscriptions', async () => {
  const started = [];
  const hub = { start: async () => started.push('start') };
  const holders = [];
  const locks = { request: (name, callback) => new Promise((release) => holders.push({ name, take: () => callback().then(release) })) };
  startEventHub(hub, locks);
  startEventHub(hub, locks);
  assert.deepEqual(holders.map((holder) => holder.name), ['thebird-event-hub', 'thebird-event-hub']);
  assert.deepEqual(started, []);
  holders[0].take();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(started, ['start']);
  await startEventHub(hub, null);
  assert.deepEqual(started, ['start', 'start']);
});

test('a source defined after the hub is bound is added to its registry and can be fired; defining a name twice throws', async () => {
  const events = createAgentEvents();
  const added = [];
  const { fired, hub } = recorder();
  events.bind({ ...hub, addSource: (definition) => added.push(definition) });
  const spec = { about: 'A browser tab changed.', extra: {}, types: { open: ['string', 'the url'] }, example: { type: 'open', filter: { type: 'open' }, prompt: 'read the tab' } };
  events.define('tabs', spec);
  assert.equal(added.length, 1);
  assert.equal(added[0].name, 'tabs');
  assert.match(added[0].example, /^events_on\(\{ source: "tabs", filter: \{"type":"open"\}/);
  events.emit('tabs', 'open', 'https://example.com/');
  assert.deepEqual(fired, [['tabs', { type: 'open', value: 'https://example.com/' }]]);
  assert.throws(() => events.define('tabs', spec), /already defined/);
  assert.throws(() => events.define('files', spec), /already defined/);
});

test('a birdman subscription matches on the type and on the tab fields of the event, and the page hub offers the source', async (t) => {
  const root = sandbox(t);
  const host = createNodeHost({ root });
  const hub = createPageEventHub(host, { resume: () => Promise.resolve() });
  t.after(() => hub.close());
  assert.ok(hub.registry.has('birdman'));
  await hub.bus.on({ id: 'tab-title', source: 'birdman', filter: { type: 'title', url: 'example.test' }, action: { type: 'notify', message: 'tab title changed' } });
  assert.deepEqual(await hub.emit('birdman', { type: 'title', value: 'A', targetId: 'T1', title: 'A', url: 'https://example.test/a' }), ['tab-title']);
  assert.deepEqual(await hub.emit('birdman', { type: 'title', value: 'B', targetId: 'T2', title: 'B', url: 'https://other.test/' }), []);
  assert.deepEqual(await hub.emit('birdman', { type: 'url', value: 'https://example.test/c', targetId: 'T1', url: 'https://example.test/c' }), []);
});

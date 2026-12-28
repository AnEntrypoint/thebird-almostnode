import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesktopBridge } from '../web/desktop-bridge.js';

const make = () => {
  const sent = [];
  const bridge = createDesktopBridge({ post: (message) => sent.push(message) });
  return { bridge, sent, types: () => sent.map((m) => m.type) };
};

test('a registered interface is announced once, updated on change, removed on unregister', () => {
  const { bridge, types } = make();
  bridge.register('panel:weather', { kind: 'panel', title: 'weather', html: '<h1>a</h1>' });
  bridge.register('panel:weather', { kind: 'panel', title: 'weather', html: '<h1>a</h1>' });
  bridge.register('panel:weather', { kind: 'panel', title: 'weather', html: '<h1>b</h1>' });
  bridge.unregister('panel:weather');
  assert.deepEqual(types(), ['interface.registered', 'interface.updated', 'interface.removed']);
});

test('syncKind adds new ids and removes the ones that vanished, only for its own kind', () => {
  const { bridge, types } = make();
  bridge.register('site:a', { kind: 'webserver' });
  bridge.syncKind('panel', new Map([['panel:x', { kind: 'panel' }], ['panel:y', { kind: 'panel' }]]));
  bridge.syncKind('panel', new Map([['panel:y', { kind: 'panel' }]]));
  assert.deepEqual(bridge.list().map((i) => i.id).sort(), ['panel:y', 'site:a']);
  assert.equal(types().filter((t) => t === 'interface.removed').length, 1);
});

test('open, focus and close run the page handler and tell the desktop', async () => {
  const { bridge, sent } = make();
  const calls = [];
  bridge.handle({ open: async (id) => calls.push(['open', id]), focus: async (id) => calls.push(['focus', id]), close: async (id) => calls.push(['close', id]) });
  bridge.register('panel:a', { kind: 'panel' });
  sent.length = 0;
  await bridge.command({ op: 'open', id: 'panel:a' });
  await bridge.command({ op: 'focus', id: 'panel:a' });
  await bridge.command({ op: 'close', id: 'panel:a' });
  assert.deepEqual(calls, [['open', 'panel:a'], ['focus', 'panel:a'], ['close', 'panel:a']]);
  assert.deepEqual(sent.map((m) => m.type), ['window.opened', 'window.focused', 'window.closed']);
});

test('a refused handler reaches the caller as an error and sends no window event', async () => {
  const { bridge, sent } = make();
  bridge.handle({ close: async () => { throw new Error('the terminal stays visible'); } });
  bridge.register('term:primary', { kind: 'terminal' });
  sent.length = 0;
  await assert.rejects(bridge.command({ op: 'close', id: 'term:primary' }), /terminal stays visible/);
  assert.deepEqual(sent, []);
});

test('open, focus and close refuse an id that is not a registered interface, before the page handler runs', async () => {
  const { bridge, sent } = make();
  const calls = [];
  bridge.handle({ open: async (id) => calls.push(id), focus: async (id) => calls.push(id), close: async (id) => calls.push(id) });
  bridge.register('term:primary', { kind: 'terminal' });
  sent.length = 0;
  for (const op of ['open', 'focus', 'close']) await assert.rejects(bridge.command({ op, id: 'panel:observability' }), /no interface panel:observability; list shows the ids/);
  assert.deepEqual(calls, []);
  assert.deepEqual(sent, []);
});

test('notify posts a notification with a title, and refuses one without', async () => {
  const { bridge, sent } = make();
  await bridge.command({ op: 'notify', title: 'server listening', body: 'port 3100', level: 'info' });
  assert.equal(sent[0].type, 'notify');
  assert.equal(sent[0].notification.title, 'server listening');
  await assert.rejects(bridge.command({ op: 'notify' }), /needs a title/);
});

test('the agent tool lists interfaces and reports errors as data', async () => {
  const { bridge } = make();
  bridge.register('craft:wordcraft', { kind: 'craft', url: 'http://x/craft-live/wordcraft/1/index.html' });
  const tool = bridge.tool();
  assert.equal(JSON.parse(await tool.execute({ action: 'list' })).interfaces[0].id, 'craft:wordcraft');
  assert.match(JSON.parse(await tool.execute({ action: 'close', id: 'x' })).error, /cannot close/);
});
test('the agent list leaves long fields out and get returns one interface whole', async () => {
  const { bridge } = make();
  const html = '<h1>' + 'x'.repeat(5000) + '</h1>';
  bridge.register('panel:weather', { kind: 'panel', title: 'weather', html });
  bridge.register('site:3000', { kind: 'webserver', title: 'port 3000', url: 'http://x/3000/' });
  const tool = bridge.tool();
  const listed = JSON.parse(await tool.execute({ action: 'list' })).interfaces;
  assert.deepEqual(listed, [{ id: 'panel:weather', kind: 'panel', title: 'weather', htmlChars: html.length }, { id: 'site:3000', kind: 'webserver', title: 'port 3000', url: 'http://x/3000/' }]);
  assert.ok(JSON.stringify(listed).length < 400);
  assert.equal(JSON.parse(await tool.execute({ action: 'get', id: 'panel:weather' })).interface.html, html);
  assert.match(JSON.parse(await tool.execute({ action: 'get', id: 'panel:none' })).error, /no interface panel:none/);
  assert.equal((await bridge.command({ op: 'list' })).interfaces[0].html, html);
});

test('an embedded page stays quiet toward its host', () => {
  const sent = [];
  globalThis.THEBIRD_EMBED = 'term';
  globalThis.parent = { postMessage: (m) => sent.push(m) };
  const bridge = createDesktopBridge();
  bridge.register('term:primary', { kind: 'terminal' });
  delete globalThis.THEBIRD_EMBED;
  delete globalThis.parent;
  assert.deepEqual(sent, []);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCraftRouter, desktopOf, surfaceOf } from '../web/craft-desktop.js';
import { craftCommand, useCraft } from '../web/craft-command.js';
import { birdmanCommand, useBirdman } from '../web/birdman-command.js';

test('a desktop is one that offers craft windows to the page it hosts', () => {
  const webxfce = { craftWindow: () => null };
  assert.equal(desktopOf({ parent: { webxfce } }), webxfce);
  assert.equal(desktopOf({ parent: { webxfce: {} } }), null);
  const alone = { webxfce };
  alone.parent = alone;
  assert.equal(desktopOf(alone), null);
  assert.equal(desktopOf({ get parent() { throw new Error('cross origin'); } }), null);
});

test('inside a desktop every app is driven in its own window, and in the craft panel otherwise', async () => {
  const seen = [];
  const control = (name) => ({ execute: async ({ app }) => seen.push(name + ' ' + app) });
  let host = null;
  let made = 0;
  const router = createCraftRouter({ panel: control('panel'), desktop: () => host, create: () => control('window' + ++made) });
  await router.execute({ app: 'gridcraft' });
  host = { craftWindow: () => null };
  await router.execute({ app: 'gridcraft' });
  await router.execute({ app: 'wordcraft' });
  await router.execute({ app: 'gridcraft' });
  assert.deepEqual(seen, ['panel gridcraft', 'window1 gridcraft', 'window2 wordcraft', 'window1 gridcraft']);
});

test('opening a desktop surface waits until the window shows the app', async () => {
  let src = null;
  const frame = { getAttribute: () => src };
  const calls = [];
  const host = { craftWindow: (app, open) => (calls.push(open), { frame: () => frame, focus: () => {} }) };
  const surface = surfaceOf(host, 'gridcraft');
  assert.equal(surface.frame(), null);
  setTimeout(() => (src = 'craft-live/gridcraft/1/index.html'), 150);
  assert.equal(await surface.open(), frame);
  assert.ok(calls.includes(true));
});

test('the craft command turns its words into one craft tool call', async () => {
  const calls = [];
  useCraft(async (input) => {
    calls.push(input);
    return JSON.stringify(input.app === 'nosuch' ? { error: 'no such app' } : { ok: true });
  });
  await craftCommand(['list']);
  await craftCommand(['wait', 'wordcraft', '90']);
  await craftCommand(['commands', 'gridcraft', 'cell']);
  await craftCommand(['run', 'wordcraft', 'file.save', '{"path":"a.docx"}'], { cwd: '/workspace/out' });
  await craftCommand(['run', 'vectorcraft', 'node.select', '{"path":"0/1"}']);
  await craftCommand(['render', 'gridcraft', 'shot.png']);
  assert.deepEqual(calls, [
    { action: 'list' },
    { action: 'wait', app: 'wordcraft', seconds: 90 },
    { action: 'commands', app: 'gridcraft', filter: 'cell' },
    { action: 'execute', app: 'wordcraft', id: 'file.save', params: { path: '/workspace/out/a.docx' } },
    { action: 'execute', app: 'vectorcraft', id: 'node.select', params: { path: '0/1' } },
    { action: 'render', app: 'gridcraft', path: '/workspace/shot.png' },
  ]);
  assert.equal((await craftCommand(['run', 'wordcraft'])).exitCode, 2);
  assert.equal((await craftCommand(['run', 'wordcraft', 'file.new', '[1]'])).exitCode, 2);
  assert.deepEqual(await craftCommand(['open', 'nosuch']), { stdout: '', stderr: 'craft: no such app\n', exitCode: 1 });
});

test('the birdman command turns its words into one browser tool call', async () => {
  const calls = [];
  useBirdman(async (input) => {
    calls.push(input);
    return JSON.stringify(input.action === 'read' ? { error: 'no tab' } : { ok: true });
  });
  await birdmanCommand(['status']);
  await birdmanCommand(['open', 'https://example.com/']);
  await birdmanCommand(['type', 'T1', '#name', 'Ada Lovelace']);
  await birdmanCommand(['screenshot', 'T1', 'tab.png'], { cwd: '/workspace/shots' });
  assert.deepEqual(calls, [
    { action: 'status' },
    { action: 'open', url: 'https://example.com/' },
    { action: 'type', target: 'T1', selector: '#name', text: 'Ada Lovelace' },
    { action: 'screenshot', target: 'T1', path: '/workspace/shots/tab.png' },
  ]);
  assert.equal((await birdmanCommand(['read', 'T9'])).exitCode, 1);
  for (const bad of [[], ['open'], ['nosuch'], ['constructor']]) assert.equal((await birdmanCommand(bad)).exitCode, 2);
});

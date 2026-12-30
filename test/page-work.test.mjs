import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWork, followTurns, guardUnload } from '../web/page-work.js';
import { withControl } from '../web/key-row.js';
import { shortcutFor, titled } from '../web/shortcuts.js';

test('only an agent run of at least the long duration is reported', () => {
  let time = 0;
  const tracked = createWork({ now: () => time, longMs: 1000 });
  const reported = [];
  tracked.onLongRun((run) => reported.push(run));
  tracked.set('command:a', true);
  tracked.set('gm', true, 'gm');
  time = 500;
  tracked.set('gm', false);
  tracked.set('gm', true, 'gm');
  time = 2000;
  tracked.set('gm', true, 'gm');
  tracked.set('gm', false);
  tracked.set('command:a', false);
  assert.deepEqual(reported, [{ agent: 'gm', ms: 1500 }]);
  assert.equal(tracked.busy(), false);
});

test('closing the page is held back only while something works, and a closed tab stops counting', () => {
  const tracked = createWork();
  const listeners = {};
  guardUnload({ addEventListener: (name, listener) => (listeners[name] = listener) }, tracked);
  const unload = () => {
    let held = false;
    listeners.beforeunload({ preventDefault: () => (held = true) });
    return held;
  };
  assert.equal(unload(), false);
  tracked.set('command:tab-1', true);
  tracked.set('edit:tab-2', true);
  assert.equal(unload(), true);
  assert.equal(tracked.busy('tab-1'), true);
  tracked.drop('tab-1');
  tracked.drop('tab-2');
  assert.equal(unload(), false);
});

test('agent turns in a session count as work from start to end', () => {
  const tracked = createWork();
  let emit;
  followTurns({ on: (_, listener) => (emit = listener) }, 'window', tracked);
  emit({ id: 's1' }, { type: 'turn/start' });
  emit({ id: 's1' }, { type: 'message' });
  assert.equal(tracked.busy('window'), true);
  emit({ id: 's1' }, { type: 'turn/end' });
  assert.equal(tracked.busy(), false);
});

test('the Ctrl key of the touch row changes the next key', () => {
  assert.equal(withControl('c'), '\x03');
  assert.equal(withControl('R'), '\x12');
  assert.equal(withControl('\x1b[C'), '\x1b[1;5C');
  assert.equal(withControl('\x1bOD'), '\x1b[1;5D');
  assert.equal(withControl('/'), '\x1f');
  assert.equal(withControl('pasted'), 'pasted');
});

test('terminal shortcuts need Alt and Shift and nothing else', () => {
  const press = (code, mods = {}) => shortcutFor({ code, altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, ...mods });
  assert.deepEqual(press('KeyT'), { action: 'open', at: null });
  assert.deepEqual(press('Digit3'), { action: 'go', at: 2 });
  assert.equal(press('KeyT', { ctrlKey: true }), null);
  assert.equal(press('KeyT', { shiftKey: false }), null);
  assert.equal(press('ArrowLeft'), null);
  assert.equal(titled('new terminal', 'open'), 'new terminal (Alt+Shift+T)');
});

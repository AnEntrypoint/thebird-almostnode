import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEventBus, createFsOps } from 'gm-lib';
import { withFreshReads } from '../web/fresh-fs-op.js';
import { startEventHub } from '../web/gm-host.js';
import { fakeDirectory } from './support/fake-opfs.mjs';

const STORE = '/workspace/.gm/sessions/events.json';
const HAS_TRANSACTIONAL_STORE = typeof createEventBus({ host: { fsOp() {} }, path: STORE }).status === 'function';
const NEEDS_PIN = HAS_TRANSACTIONAL_STORE ? false : 'needs the gm-lib pin with the transactional event store (gm-lib 5d24aa5); the vendored copies move with it';

let windows = 0;
const openWindow = async (opfs) => {
  windows += 1;
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
  const shim = await import(`../web/shims/fs.js?window=${windows}`);
  await shim.hydrate();
  const op = withFreshReads(createFsOps(shim), shim.refreshFromDisk);
  const fsOp = async (payload) => {
    try {
      return await op(payload);
    } finally {
      await shim.flushFs();
    }
  };
  return { shim, fsOp };
};

const sharedLock = () => {
  let holder = Promise.resolve();
  return (_key, work) => {
    const run = holder.then(work);
    holder = run.catch(() => {});
    return run;
  };
};

const text = async (window, path, fresh = true) => (await window.fsOp({ op: 'read', path, fresh })).text;
const fires = [];
const notify = { notify: async ({ sub }) => fires.push(sub.id) };

test('a window that hydrated before another window saved sees the other window\'s file, its changes and its removal when the read is fresh, before the other window\'s broadcast arrives', async () => {
  const opfs = fakeDirectory();
  const first = await openWindow(opfs);
  const second = await openWindow(opfs);
  await first.fsOp({ op: 'write', path: STORE, content: 'one' });
  assert.equal((await second.fsOp({ op: 'exists', path: STORE })).exists, false);
  assert.equal((await second.fsOp({ op: 'exists', path: STORE, fresh: true })).exists, true);
  assert.equal(await text(second, STORE), 'one');
  await first.fsOp({ op: 'write', path: STORE, content: 'two' });
  assert.equal(await text(second, STORE, false), 'one');
  assert.equal(await text(second, STORE), 'two');
  await first.fsOp({ op: 'remove', path: STORE });
  assert.equal((await second.fsOp({ op: 'exists', path: STORE, fresh: true })).exists, false);
});

test('a fresh read never replaces a file the window has not flushed yet', async () => {
  const opfs = fakeDirectory();
  const first = await openWindow(opfs);
  const second = await openWindow(opfs);
  await first.fsOp({ op: 'write', path: STORE, content: 'disk' });
  second.shim.mkdirSync('/workspace/.gm/sessions', { recursive: true });
  second.shim.writeFileSync(STORE, 'unflushed');
  await second.shim.refreshFromDisk(STORE);
  assert.equal(second.shim.readFileSync(STORE, 'utf8'), 'unflushed');
});

test('a window\'s flushed writes, removals, directories and links reach every other window without a fresh read, and never replace an unflushed change', async () => {
  const opfs = fakeDirectory();
  const first = await openWindow(opfs);
  const second = await openWindow(opfs);
  const settled = async (check) => {
    for (let tries = 0; tries < 100 && !check(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    return check();
  };
  const seen = (path) => (second.shim.existsSync(path) ? second.shim.readFileSync(path, 'utf8') : undefined);
  await first.fsOp({ op: 'write', path: '/workspace/notes/a.txt', content: 'from the first window' });
  assert.equal(await settled(() => seen('/workspace/notes/a.txt') === 'from the first window'), true);
  await first.fsOp({ op: 'write', path: '/workspace/notes/a.txt', content: 'edited' });
  assert.equal(await settled(() => seen('/workspace/notes/a.txt') === 'edited'), true);
  first.shim.mkdirSync('/workspace/empty/inner', { recursive: true });
  first.shim.symlinkSync('/workspace/notes/a.txt', '/workspace/link.txt');
  await first.shim.flushFs();
  assert.equal(await settled(() => second.shim.existsSync('/workspace/empty/inner') && seen('/workspace/link.txt') === 'edited'), true);
  second.shim.writeFileSync('/workspace/notes/b.txt', 'unflushed here');
  first.shim.writeFileSync('/workspace/notes/b.txt', 'flushed there');
  await first.shim.flushFs();
  await first.fsOp({ op: 'remove', path: '/workspace/notes/a.txt' });
  assert.equal(await settled(() => !second.shim.existsSync('/workspace/notes/a.txt')), true);
  assert.equal(seen('/workspace/notes/b.txt'), 'unflushed here');
});

test('the page starts the clock behind the Web Lock and marks the hub as queued first, so events_list can say another window ticks', async () => {
  const calls = [];
  const hub = { queued: () => calls.push('queued'), start: async () => calls.push('start') };
  const locks = { request: (name, callback) => (calls.push(`request ${name}`), callback()) };
  startEventHub(hub, locks);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls, ['queued', 'request thebird-event-hub', 'start']);
});

test('two windows, each with its own memory over one OPFS and one lock, keep every timer, rewind no count, and a window that reloads afterwards sees all of it', { skip: NEEDS_PIN }, async () => {
  const opfs = fakeDirectory();
  const lock = sharedLock();
  const clock = { now: 1000 };
  const first = await openWindow(opfs);
  const second = await openWindow(opfs);
  const busOf = (window) => createEventBus({ host: { fsOp: window.fsOp, withLock: lock }, path: STORE, actions: notify, now: () => clock.now });
  const bus1 = busOf(first);
  const bus2 = busOf(second);
  await bus1.on({ id: 'timer-272', source: 'timer', every: '1m', action: { type: 'notify', message: 'x' } });
  await bus2.on({ id: 'probe', source: 'timer', every: '1h', action: { type: 'notify', message: 'x' } });
  for (const at of [61000, 121000, 181000]) await bus1.tick(at);
  await bus2.on({ id: 'second-window', source: 'timer', every: '1h', action: { type: 'notify', message: 'x' } });
  const third = await openWindow(opfs);
  const bus3 = busOf(third);
  await bus3.reload();
  const rows = Object.fromEntries((await bus3.list()).map((sub) => [sub.id, sub]));
  assert.deepEqual(Object.keys(rows).sort(), ['probe', 'second-window', 'timer-272']);
  assert.equal(rows['timer-272'].fired, 3);
  assert.equal(rows['timer-272'].nextAt, 241000);
});

test('a window unloading in the middle of its save leaves events.json as it was, and the next window starts with every timer', { skip: NEEDS_PIN }, async () => {
  const opfs = fakeDirectory();
  const lock = sharedLock();
  const clock = { now: 1000 };
  const first = await openWindow(opfs);
  const bus1 = createEventBus({ host: { fsOp: first.fsOp, withLock: lock }, path: STORE, actions: notify, now: () => clock.now });
  await bus1.on({ id: 'timer-272', source: 'timer', every: '1m', action: { type: 'notify', message: 'x' } });
  await bus1.on({ id: 'timer-273', source: 'timer', every: '1m', action: { type: 'notify', message: 'x' } });
  const before = await text(first, STORE);
  const dying = createEventBus({
    host: { withLock: lock, fsOp: async (payload) => (payload.op === 'rename' ? Promise.reject(new Error('page unloaded')) : first.fsOp(payload)) },
    path: STORE,
    actions: notify,
    now: () => clock.now,
  });
  await assert.rejects(dying.on({ id: 'late', source: 'timer', every: '1m', action: { type: 'notify', message: 'x' } }), /page unloaded/);
  const next = await openWindow(opfs);
  assert.equal(await text(next, STORE), before);
  const bus2 = createEventBus({ host: { fsOp: next.fsOp, withLock: lock }, path: STORE, actions: notify, now: () => clock.now });
  assert.deepEqual((await bus2.list()).map((sub) => sub.id).sort(), ['timer-272', 'timer-273']);
});

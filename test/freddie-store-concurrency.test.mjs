import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory, fakeStore } from './support/fake-opfs.mjs';

test('concurrent appends to one log keep every line whole, and a first write followed by appends keeps its header', async () => {
  const store = fakeStore(fakeDirectory());
  const path = 'sessions/a.jsonl';
  const lines = Array.from({ length: 40 }, (_, at) => `{"n":${at},"pad":"${'x'.repeat(at * 3)}"}\n`);
  const header = '{"type":"session","id":"a"}\n';
  await Promise.all([store.write(path, header), ...lines.map((line) => store.append(path, line))]);
  const text = await store.text(path);
  const got = text.split('\n').filter(Boolean);
  assert.equal(got[0], header.trim());
  assert.deepEqual(got.slice(1).sort(), lines.map((line) => line.trim()).sort());
  for (const line of got) assert.doesNotThrow(() => JSON.parse(line));
});

test('a remove waits for the writes queued before it', async () => {
  const store = fakeStore(fakeDirectory());
  const writing = store.write('x/y.txt', 'data');
  const removing = store.remove('x/y.txt');
  await writing;
  assert.equal(await removing, true);
  assert.equal(await store.text('x/y.txt'), undefined);
});

test('an append that expects a revision fails when another window wrote since, and one that must not create fails on a deleted log', async () => {
  const dir = fakeDirectory();
  const mine = fakeStore(dir);
  const theirs = fakeStore(dir);
  const path = 'sessions/b.jsonl';
  const first = await mine.write(path, 'header\n');
  const second = await mine.append(path, 'one\n', { expect: first, create: false });
  assert.notEqual(second, first);
  await theirs.append(path, 'two\n', { create: false });
  await assert.rejects(mine.append(path, 'three\n', { expect: second, create: false }), { name: 'StoreConflictError' });
  assert.equal(await mine.text(path), 'header\none\ntwo\n');
  await theirs.remove(path);
  await assert.rejects(mine.append(path, 'four\n', { create: false }), { name: 'StoreMissingError' });
  assert.equal(await mine.text(path), undefined);
});

test('claiming the Freddie store a second time fails with a message that names the sandbox, and succeeds again once the first holder is gone', async () => {
  const { claimFreddieStore } = await import('../web/freddie/store.js');
  const held = new Map();
  const locks = {
    request: (name, { signal }, work) => new Promise((resolve, reject) => {
      if (held.has(name)) return reject(new Error('timeout'));
      held.set(name, true);
      resolve(work());
    }),
  };
  await claimFreddieStore('thebird-freddie', { locks, sandbox: 'default' });
  await assert.rejects(claimFreddieStore('thebird-freddie', { locks, sandbox: 'default' }), /already open in another tab on the sandbox "default".*Close that tab and this one connects on its next retry.*\?sandbox=second/);
  await claimFreddieStore('thebird-freddie--work', { locks, sandbox: 'work' });
  await assert.rejects(claimFreddieStore('thebird-freddie--work', { locks, sandbox: 'work' }), /on the sandbox "work".*\?sandbox=work-2/);
});

test('a browser that refuses file storage still gets a working store that lives only for the page, with a warning', async () => {
  const { openFreddieStore } = await import('../web/freddie/store.js');
  const warnings = [];
  const warn = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    const store = await openFreddieStore('refused-mount');
    await store.write('sessions/a.jsonl', 'line\n');
    assert.equal(await store.text('sessions/a.jsonl'), 'line\n');
  } finally {
    console.warn = warn;
  }
  assert.match(warnings.join('\n'), /refused its file storage.*will not be kept after this page closes/);
});

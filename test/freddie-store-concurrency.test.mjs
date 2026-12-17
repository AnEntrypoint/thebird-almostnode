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

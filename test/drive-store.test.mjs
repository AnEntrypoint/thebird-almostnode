import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openJournal, openStore } from '../web/drive/store.js';

const memory = (text = '') => ({
  read: () => text,
  append: (more) => (text += more),
  rewrite: (all) => (text = all),
  close() {},
});

test('what is known survives a restart, also when the last line was cut off', async () => {
  const journal = memory();
  const store = openStore({ journal });
  store.items.set('a', { n: 1 });
  store.together(() => {
    store.items.set('b', { n: 2 });
    store.sending.set('b', { sent: ['x'] });
    store.items.delete('a');
  });
  journal.append('[["item","c",{"n":');
  const again = openStore({ journal });
  assert.deepEqual([...again.items.values()], [{ n: 2 }]);
  assert.deepEqual(again.sending.get('b'), { sent: ['x'] });
});

test('nothing is noted before the files it speaks of are written', async () => {
  const journal = memory();
  let unwritten = true;
  let written;
  const flushed = new Promise((resolve) => (written = resolve));
  const store = openStore({ journal, durable: () => flushed, unwritten: () => unwritten });
  store.items.set('a', 1);
  store.items.set('b', 2);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(journal.read(), '[]\n');
  unwritten = false;
  written();
  await store.durable();
  assert.deepEqual([...openStore({ journal: memory(journal.read()) }).items.entries()], [['a', 1], ['b', 2]]);
});

test('a change is noted later when the files could not be written at first', async () => {
  const journal = memory();
  let broken = true;
  let unwritten = true;
  const durable = async () => {
    if (broken) throw new Error('no room');
    unwritten = false;
  };
  const store = openStore({ journal, durable, unwritten: () => unwritten, log: () => {} });
  store.items.set('a', 1);
  await store.durable();
  assert.equal(journal.read(), '[]\n');
  broken = false;
  store.items.set('b', 2);
  await store.durable();
  assert.deepEqual([...openStore({ journal: memory(journal.read()) }).items.entries()], [['a', 1], ['b', 2]]);
});

test('a journal that grew large is written anew in one piece', () => {
  const journal = memory();
  const store = openStore({ journal });
  for (let i = 0; i < 3000; i += 1) store.settings.set('history', `${i} ${'x'.repeat(1000)}`);
  assert.ok(journal.read().length < 1.5 * 1024 ** 2, String(journal.read().length));
  assert.ok(openStore({ journal }).settings.get('history').startsWith('2999 '));
});

const syncFiles = () => {
  const files = new Map();
  return {
    files,
    getFileHandle: async (name) => {
      if (!files.has(name)) files.set(name, { bytes: new Uint8Array() });
      const file = files.get(name);
      return {
        createSyncAccessHandle: async () => ({
          getSize: () => file.bytes.length,
          read: (into, { at }) => into.set(file.bytes.subarray(at, at + into.length)),
          write(bytes, { at }) {
            const next = new Uint8Array(Math.max(file.bytes.length, at + bytes.length));
            next.set(file.bytes);
            next.set(bytes, at);
            file.bytes = next;
          },
          truncate: (size) => (file.bytes = file.bytes.slice(0, size)),
          flush() {},
          close() {},
        }),
      };
    },
  };
};

test('the journal in the browser keeps the last whole copy, whenever the tab was closed', async () => {
  const directory = syncFiles();
  const read = async () => (await openJournal(directory)).read();
  const journal = await openJournal(directory);
  journal.rewrite('[1]\n');
  journal.append('[2]\n');
  assert.equal(await read(), '[1]\n[2]\n');
  journal.rewrite('[3]\n');
  assert.equal(await read(), '[3]\n');
  const [newest, other] = [...directory.files.values()].sort((a, b) => b.bytes.length - a.bytes.length);
  other.bytes = new TextEncoder().encode('#9\n[half a li');
  assert.equal(await read(), '[3]\n');
  assert.ok(newest.bytes.length);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps, createSessionStore } from 'gm-lib';
import { startProviderServer } from 'gm-lib/testing';
import { fakeDirectory, fakeStore } from './support/fake-opfs.mjs';
import { createStore } from '../web/freddie/store.js';
import { start } from '../web/vendor/freddie/host.js';

const counted = () => {
  const root = fakeDirectory();
  const opened = [];
  const open = root.getDirectoryHandle;
  root.getDirectoryHandle = (name, options) => {
    opened.push(name);
    return open(name, options);
  };
  return { root, opened };
};

test('the store opens each directory handle once and lists a folder with revisions and header bytes', async () => {
  const { root, opened } = counted();
  const store = createStore(root);
  await store.write('sessions/a.jsonl', '{"id":"a"}\nrest of a\n');
  await store.write('sessions/b.jsonl', '{"id":"b"}\n');
  await store.read('sessions/a.jsonl');
  await store.text('sessions/b.jsonl');
  assert.deepEqual(opened, ['sessions']);
  const files = await store.files('sessions');
  assert.deepEqual(files.map((file) => file.name).sort(), ['a.jsonl', 'b.jsonl']);
  const a = files.find((file) => file.name === 'a.jsonl');
  assert.equal(new TextDecoder().decode(await a.head(10)), '{"id":"a"}');
  await store.append('sessions/a.jsonl', 'more\n');
  const again = (await store.files('sessions')).find((file) => file.name === 'a.jsonl');
  assert.notEqual(again.revision, a.revision);
  assert.deepEqual(await store.files('missing'), []);
});

const workspaceHost = (root, reads) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return {
    workspace: '/workspace',
    fsOp: (payload) => {
      if (payload.op === 'read') reads.push(payload.path);
      return run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) });
    },
    bash: async () => ({ ok: true, exitCode: 0, output: '' }),
  };
};

test('the gm session scan summarizes only the wanted records, caches by revision and sees a changed record', async () => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-scan-'));
  const reads = [];
  const host = workspaceHost(root, reads);
  const gm = createSessionStore(host);
  for (const id of ['one', 'two', 'three']) await gm.save({ id, model: 'm', messages: [{ role: 'user', content: `prompt ${id}` }] });
  const stub = await startProviderServer(() => ({ text: 'ok' }));
  const freddie = await start({ host, gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }), store: fakeStore(fakeDirectory()), ui: true });
  try {
    const sessions = freddie.ctx.get('gmSessions');
    reads.length = 0;
    const booted = await sessions.scan();
    assert.deepEqual(booted.ids.sort(), ['one', 'three', 'two']);
    assert.equal(booted.records.length, 3);
    assert.equal(reads.length, 0);
    for (const id of ['four', 'five']) await gm.save({ id, model: 'm', messages: [{ role: 'user', content: `prompt ${id}` }] });
    reads.length = 0;
    const partial = await sessions.scan((id) => id !== 'five');
    assert.equal(partial.ids.length, 5);
    assert.deepEqual(partial.records.map((record) => record.id).sort(), ['four', 'one', 'three', 'two']);
    assert.equal(reads.length, 1);
    await gm.save({ id: 'one', model: 'm', title: 'renamed', messages: [{ role: 'user', content: 'prompt one' }, { role: 'assistant', content: 'a' }] });
    const changed = await sessions.scan();
    assert.equal(changed.records.find((record) => record.id === 'one').title, 'renamed');
    assert.equal(changed.records.length, 5);
    assert.deepEqual((await sessions.list()).map((record) => record.id).sort(), ['five', 'four', 'one', 'three', 'two']);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

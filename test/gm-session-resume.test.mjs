import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSessionStore } from '../web/gm-session.js';

const memoryHost = () => {
  const files = new Map();
  return {
    fsOp: async ({ op, path, content }) => {
      if (op === 'exists') return { path, exists: files.has(path) };
      if (op === 'read') {
        if (!files.has(path)) throw new Error('ENOENT: no such file or directory, open ' + path);
        return { path, text: files.get(path) };
      }
      if (op === 'write') {
        files.set(path, content);
        return { path, created: true };
      }
      throw new Error('unsupported op ' + op);
    },
  };
};

test('a session that was never saved loads as null, so resuming it starts fresh', async () => {
  const store = createSessionStore(memoryHost());
  assert.equal(await store.load('session_never_saved'), null);
});

test('a saved session loads back with its messages', async () => {
  const store = createSessionStore(memoryHost());
  const id = store.newId();
  const messages = [{ role: 'user', content: 'hi' }];
  await store.save({ id, model: 'stub-model', messages, title: 'hi' });
  assert.deepEqual((await store.load(id)).messages, messages);
});

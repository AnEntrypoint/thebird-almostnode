import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bindRuntimeHost, thebirdRuntime } from '../web/freddie/runtime-thebird.js';

const withNavigator = async (value, run) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true });
  try {
    return await run();
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
};

test('the page statfs reports the browser storage quota as disk and refuses when the browser has none', async () => {
  const { statfs } = thebirdRuntime.fsPromises;
  const stats = await withNavigator({ storage: { estimate: async () => ({ quota: 1073741824, usage: 268435456 }) } }, () => statfs('/workspace'));
  assert.deepEqual(stats, { bsize: 4096, blocks: 262144, bavail: 196608 });
  await withNavigator({}, async () => assert.rejects(statfs('/workspace'), { code: 'ENOSYS' }));
});

test('the page readFile reads workspace text through the file system provider and names missing, directory and binary targets', async () => {
  const files = { '/workspace/a.txt': { text: 'hello', type: 'file' }, '/workspace/bin': { binary: true, type: 'file' }, '/workspace/dir': { type: 'directory' } };
  bindRuntimeHost({
    fsOp: async ({ op, path }) => {
      const entry = files[path];
      if (op === 'stat') return entry ? { exists: true, type: entry.type, size: 5 } : { exists: false };
      if (op === 'read') return { text: entry.text, binary: entry.binary === true };
      throw new Error(`unexpected ${op}`);
    },
  });
  const { readFile } = thebirdRuntime.fsPromises;
  assert.equal(await readFile('/workspace/a.txt', 'utf8'), 'hello');
  assert.equal((await readFile('/workspace/a.txt')).toString(), 'hello');
  assert.equal(await readFile('a.txt', 'utf8'), 'hello');
  await assert.rejects(readFile('/workspace/missing', 'utf8'), { code: 'ENOENT' });
  await assert.rejects(readFile('/workspace/dir', 'utf8'), { code: 'EISDIR' });
  await assert.rejects(readFile('/workspace/bin', 'utf8'), { code: 'ERR_BINARY' });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thebirdRuntime } from '../web/freddie/runtime-thebird.js';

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

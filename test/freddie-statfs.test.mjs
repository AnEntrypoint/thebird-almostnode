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

test('the page readFile reads workspace text and binary through the file system provider', async () => {
  const files = { '/workspace/a.txt': { text: 'hello' }, '/workspace/bin': { binary: true, base64: btoa('\u0001\u0002ab') } };
  bindRuntimeHost({
    fsOp: async ({ op, path }) => {
      const entry = files[path];
      if (op === 'read') return { text: entry.text, binary: entry.binary === true };
      if (op === 'readBase64') return { base64: entry.base64 };
      throw new Error(`unexpected ${op}`);
    },
  });
  const { readFile } = thebirdRuntime.fsPromises;
  assert.equal(await readFile('/workspace/a.txt', 'utf8'), 'hello');
  assert.equal(await readFile('a.txt', { encoding: 'utf8' }), 'hello');
  assert.equal(new TextDecoder().decode(await readFile('/workspace/a.txt')), 'hello');
  assert.deepEqual([...await readFile('/workspace/bin')], [1, 2, 97, 98]);
});

test('opendir on a missing directory fails with an ENOENT code so callers can treat it as empty', async () => {
  bindRuntimeHost({ fsOp: async ({ path }) => { throw new Error(`ENOENT: no such file or directory: ${path}`); } });
  await assert.rejects(thebirdRuntime.fsPromises.opendir('/workspace/specs'), { code: 'ENOENT' });
});

test('the page util compares like isDeepStrictEqual, which agent-instructions and compaction-basic import, and names the provider for what it lacks', () => {
  const { isDeepStrictEqual, inspect, promisify, parseEnv } = thebirdRuntime.util;
  assert.equal(isDeepStrictEqual({ a: [1, { b: 'x' }], n: NaN }, { a: [1, { b: 'x' }], n: NaN }), true);
  assert.equal(isDeepStrictEqual({ a: 1 }, { a: 1, b: undefined }), false);
  assert.equal(isDeepStrictEqual([1, 2], { 0: 1, 1: 2, length: 2 }), false);
  assert.equal(isDeepStrictEqual({ a: 1 }, { a: '1' }), false);
  assert.equal(isDeepStrictEqual(new Map([['k', [1]]]), new Map([['k', [1]]])), true);
  assert.equal(isDeepStrictEqual(new Set([1, 2]), new Set([2, 1])), true);
  assert.equal(isDeepStrictEqual(new Date(5), new Date(6)), false);
  assert.equal(typeof inspect, 'function');
  assert.equal(typeof promisify, 'function');
  assert.throws(() => parseEnv(''), /util\.parseEnv is not available in the page host/);
});

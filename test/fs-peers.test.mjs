import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory } from './support/fake-opfs.mjs';

let windows = 0;
const openWindow = async (opfs) => {
  windows += 1;
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
  const shim = await import(`../web/shims/fs.js?peers=${windows}`);
  await shim.hydrate();
  return shim;
};

const settled = async (check) => {
  for (let tries = 0; tries < 100 && !check(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  return check();
};

const writtenBehind = (directory, name, write) => ({
  ...directory,
  getDirectoryHandle: async (child, options) => writtenBehind(await directory.getDirectoryHandle(child, options), child, write),
  entries: async function* entries() {
    for await (const [child, entry] of directory.entries()) yield [child, entry.kind === 'directory' ? writtenBehind(entry, child, write) : entry];
    if (name === 'workspace') await write();
  },
});

test('a window that is opened while another one writes learns of what its own reading missed', async () => {
  const opfs = fakeDirectory();
  const one = await openWindow(opfs);
  one.mkdirSync('/workspace');
  one.writeFileSync('/workspace/early', '1');
  await one.flushFs();
  const two = await openWindow(writtenBehind(opfs, '', async () => {
    one.writeFileSync('/workspace/late', '2');
    await one.flushFs();
  }));
  assert.equal(await settled(() => two.existsSync('/workspace/late')), true);
  assert.equal(two.readFileSync('/workspace/early', 'utf8'), '1');
});

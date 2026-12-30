import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryDirectory } from '../web/freddie/memory-directory.js';

const unreadable = () => Object.assign(new Error('The requested file could not be read'), { name: 'NotReadableError' });

const rewrittenWhileRead = (directory, times) => ({
  ...directory,
  entries: async function* entries() {
    for await (const [name, handle] of directory.entries()) {
      if (handle.kind === 'directory') yield [name, rewrittenWhileRead(handle, times)];
      else yield [name, {
        kind: 'file',
        getFile: async () => {
          const file = await handle.getFile();
          if (times[name] > 0) {
            times[name] -= 1;
            return { lastModified: file.lastModified, arrayBuffer: async () => Promise.reject(unreadable()) };
          }
          return file;
        },
      }];
    }
  },
  getDirectoryHandle: async (name, options) => rewrittenWhileRead(await directory.getDirectoryHandle(name, options), times),
});

test('a tab that starts while another writes a file reads it again instead of failing', async (t) => {
  const disk = memoryDirectory();
  const shim = await import('../web/shims/fs.js?starting');
  const times = { 'busy.txt': 3 };
  const real = Object.getOwnPropertyDescriptor(navigator, 'storage');
  t.after(() => (real ? Object.defineProperty(navigator, 'storage', real) : delete navigator.storage));
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => rewrittenWhileRead(disk, times) } });
  const workspace = await disk.getDirectoryHandle(shim.MOUNT, { create: true });
  const writable = await (await workspace.getFileHandle('busy.txt', { create: true })).createWritable();
  await writable.write('written');
  await writable.close();

  await shim.hydrate();
  assert.equal(shim.readFileSync('/busy.txt', 'utf8'), 'written');
  assert.equal(times['busy.txt'], 0);
});

const gone = () => Object.assign(new Error('A requested file or directory could not be found'), { name: 'NotFoundError' });

const removedAfterListing = (directory, names) => ({
  ...directory,
  entries: async function* entries() {
    for await (const [name, handle] of directory.entries()) {
      if (!names.has(name)) yield [name, handle.kind === 'directory' ? removedAfterListing(handle, names) : handle];
      else if (handle.kind === 'file') yield [name, { kind: 'file', getFile: async () => Promise.reject(gone()) }];
      else yield [name, { kind: 'directory', entries: () => ({ [Symbol.asyncIterator]: () => ({ next: async () => Promise.reject(gone()) }) }) }];
    }
  },
  getDirectoryHandle: async (name, options) => removedAfterListing(await directory.getDirectoryHandle(name, options), names),
});

test('a tab that starts while another removes files starts without them', async (t) => {
  const disk = memoryDirectory();
  const shim = await import('../web/shims/fs.js?removing');
  const real = Object.getOwnPropertyDescriptor(navigator, 'storage');
  t.after(() => (real ? Object.defineProperty(navigator, 'storage', real) : delete navigator.storage));
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => removedAfterListing(disk, new Set(['temporary.txt', 'scratch'])) } });
  const workspace = await disk.getDirectoryHandle(shim.MOUNT, { create: true });
  for (const name of ['kept.txt', 'temporary.txt']) {
    const writable = await (await workspace.getFileHandle(name, { create: true })).createWritable();
    await writable.write(name);
    await writable.close();
  }
  await workspace.getDirectoryHandle('scratch', { create: true });

  await shim.hydrate();
  assert.equal(shim.readFileSync('/kept.txt', 'utf8'), 'kept.txt');
  assert.equal(shim.existsSync('/temporary.txt'), false);
});

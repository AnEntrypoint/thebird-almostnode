import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';

test('a tab refused because another tab holds the sandbox connects on a later request once that tab lets go', async () => {
  const held = new Set();
  const locks = {
    request: (name, options, work) => {
      if (typeof options === 'function') return Promise.resolve().then(options);
      if (name !== 'freddie-ui:thebird-freddie') return Promise.resolve().then(work);
      return new Promise((resolve, reject) => {
        if (!held.has(name)) { held.add(name); return resolve(work()); }
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
      });
    },
  };
  Object.defineProperty(globalThis.navigator, 'locks', { value: locks, configurable: true });
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => { throw new Error('no file storage in this test'); } }, configurable: true });
  held.add('freddie-ui:thebird-freddie');
  const { startPageFreddie } = await import('../web/freddie-page.js');
  const root = mkdtempSync(join(tmpdir(), 'busy-'));
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  const gmHost = { fsOp: (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) }), bash: async () => ({ ok: true, exitCode: 0, output: '' }) };
  await assert.rejects(startPageFreddie(gmHost, { ui: true }), /already open in another tab on the sandbox "default"/);
  held.delete('freddie-ui:thebird-freddie');
  const freddie = await startPageFreddie(gmHost, { ui: true });
  assert.equal(typeof freddie.fetch, 'function');
});

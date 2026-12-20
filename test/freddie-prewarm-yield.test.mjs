import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
import { startProviderServer } from 'gm-lib/testing';
import { fakeDirectory } from './support/fake-opfs.mjs';

const sandbox = (id) => Object.defineProperty(globalThis, 'location', { value: { search: `?sandbox=${id}` }, configurable: true });

test('a tab that only prewarmed Freddie yields it to a tab that opens Freddie, and a tab that opened it keeps it', async () => {
  const stub = await startProviderServer(() => ({ usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }, text: 'ok' }));
  const opfs = fakeDirectory();
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
  globalThis.THEBIRD_GM = { apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url };
  const root = mkdtempSync(join(tmpdir(), 'prewarm-'));
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  const gmHost = { fsOp: (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) }), bash: async () => ({ ok: true, exitCode: 0, output: '' }) };
  const tabs = {};
  const seen = {};
  for (const name of ['a', 'b', 'c', 'd']) {
    tabs[name] = await import(`../web/freddie-page.js?tab=${name}`);
    seen[name] = [];
    tabs[name].watchFreddieOwner((state) => seen[name].push(state));
  }
  const held = [];
  try {
    sandbox('yield');
    const warmup = new AbortController();
    const warming = tabs.a.startPageFreddie(gmHost, { ui: true, warm: true });
    const aborted = tabs.a.startPageFreddie(gmHost, { ui: true, signal: warmup.signal });
    warmup.abort();
    assert.equal(aborted, warming);
    await warming;
    assert.deepEqual(seen.a, ['warm']);
    const b = await tabs.b.startPageFreddie(gmHost, { ui: true });
    held.push(b);
    assert.deepEqual(seen, { a: ['warm', 'yielded'], b: ['here'], c: [], d: [] });
    await assert.rejects(tabs.a.startPageFreddie(gmHost, { ui: true }), { name: 'FreddieBusyError', reason: 'busy' });
    assert.deepEqual(seen.a, ['warm', 'yielded', 'busy']);
    assert.deepEqual(seen.b, ['here']);

    sandbox('waiting');
    const opening = new AbortController();
    const c = tabs.c.startPageFreddie(gmHost, { ui: true, warm: true });
    const request = tabs.c.startPageFreddie(gmHost, { ui: true, signal: opening.signal });
    while (!(await navigator.locks.query()).held.some((lock) => lock.name === 'freddie-ui:thebird-freddie--waiting')) await new Promise((done) => setTimeout(done, 1));
    assert.deepEqual(seen.c, []);
    const refused = assert.rejects(tabs.d.startPageFreddie(gmHost, { ui: true }), { name: 'FreddieBusyError', reason: 'busy' });
    held.push(await c);
    assert.equal(await request, await c);
    await refused;
    assert.deepEqual(seen.c, ['here']);
    assert.deepEqual(seen.d, ['busy']);
  } finally {
    for (const freddie of held) await freddie.dispose();
    delete globalThis.THEBIRD_GM;
    delete globalThis.location;
    await stub.close();
  }
});

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { download } from '../src/unkernel.js';

test('a release file is asked for again when the connection drops, and a missing one is not', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'thebird-download-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const answers = [
    () => Promise.reject(new TypeError('fetch failed')),
    () => new Response(new ReadableStream({ start: (stream) => stream.error(new Error('other side closed')) })),
    () => new Response('whole'),
    () => new Response(null, { status: 404 }),
  ];
  const fetched = t.mock.method(globalThis, 'fetch', async () => answers.shift()());
  assert.equal(await download('tag', 'name', join(folder, 'file')), true);
  assert.equal(readFileSync(join(folder, 'file'), 'utf8'), 'whole');
  assert.equal(await download('tag', 'gone', join(folder, 'gone')), false);
  assert.equal(fetched.mock.callCount(), 4);
});

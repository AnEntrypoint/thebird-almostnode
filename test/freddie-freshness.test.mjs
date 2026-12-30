import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freddieChanges } from '../scripts/freddie-freshness.mjs';

const answering = async (response, use) => {
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(url);
    return response;
  };
  try {
    await use(asked);
  } finally {
    globalThis.fetch = real;
  }
};

test('only changes under framework, packages and apps make the vendored Freddie host stale', () => {
  const files = ['docs/a.md', 'packages/tools/bash/src/index.js', '.github/workflows/ci.yml', 'apps/web/index.html', 'framework/cordis/src/index.js'].map((filename) => ({ filename }));
  return answering(Response.json({ status: 'ahead', ahead_by: 3, files }), async (asked) => {
    const { changed, total, ahead } = await freddieChanges('a'.repeat(40), 'main');
    assert.deepEqual(changed.map((file) => file.filename), ['packages/tools/bash/src/index.js', 'apps/web/index.html', 'framework/cordis/src/index.js']);
    assert.deepEqual([total, ahead], [5, 3]);
    assert.deepEqual(asked, [`https://api.github.com/repos/AnEntrypoint/freddie/compare/${'a'.repeat(40)}...main`]);
  });
});

test('a comparison GitHub refuses is an error, never a fresh host', () => answering(new Response('rate limited', { status: 403 }), () => assert.rejects(freddieChanges('b'.repeat(40), 'main'), /compare bbbbbbbb\.\.\.main: 403/)));

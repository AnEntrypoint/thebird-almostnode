import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSiteFs } from '../web/linux/site-fs.js';

const SITE = { 'https://site.test/base/web/rpc.js': 'rpc', 'https://site.test/base/gm-lib/package.json': '{}', 'https://site.test/base/gm-lib/src/node/index.js': 'gm' };

const mounted = () => {
  const asked = [];
  const fs = createSiteFs({
    base: 'https://site.test/base/web/machine-host.js',
    held: { '/package.json': '{"type":"module"}' },
    read: async (url) => {
      asked.push(url);
      if (url.endsWith('/broken.js') && asked.length < 2) throw new Error('offline');
      return url in SITE ? new TextEncoder().encode(SITE[url]) : url.endsWith('/broken.js') ? new Uint8Array(1) : null;
    },
  });
  const text = async (path) => new TextDecoder().decode((await fs.open(path)).read(0, 100));
  return { fs, text, asked };
};

test('the machine reads the files of the site and its packages, each fetched once', async () => {
  const { fs, text, asked } = mounted();
  assert.equal(await text('/rpc.js'), 'rpc');
  assert.equal(await text('/rpc.js'), 'rpc');
  assert.equal(await text('/node_modules/gm-lib/src/node/index.js'), 'gm');
  assert.equal(await text('/package.json'), '{"type":"module"}');
  assert.deepEqual(await fs.getattr('/node_modules/gm-lib/package.json'), { type: 'file', mode: 0o755, size: 2 });
  assert.equal((await fs.getattr('/linux/guest')).type, 'dir');
  assert.deepEqual(asked.toSorted(), Object.keys(SITE).toSorted());
});

test('a file the site does not have is missing, a package.json between folders is not asked for, and a failed download is tried again', async () => {
  const { fs, asked } = mounted();
  await assert.rejects(fs.open('/linux/package.json'), { code: 'ENOENT' });
  await assert.rejects(fs.getattr('/linux/node_modules/gm-lib/package.json'), { code: 'ENOENT' });
  assert.deepEqual(asked, []);
  await assert.rejects(fs.open('/broken.js'), /offline/);
  assert.equal((await fs.getattr('/broken.js')).size, 1);
  await assert.rejects(fs.open('/none.js'), { code: 'ENOENT' });
});

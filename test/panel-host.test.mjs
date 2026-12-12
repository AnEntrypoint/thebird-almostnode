import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSrcdoc } from '../web/panel-host.js';

test('buildSrcdoc inlines a stylesheet and a script that sit beside index.html', () => {
  const files = {
    'index.html': '<link rel="stylesheet" href="a.css"><div id=x></div><script src="a.js"></script>',
    'a.css': 'body{color:red}',
    'a.js': 'document.title = "t"',
  };
  const doc = buildSrcdoc(files);
  assert.match(doc, /<style>body\{color:red\}<\/style>/);
  assert.match(doc, /<script>document\.title = "t"<\/script>/);
  assert.doesNotMatch(doc, /href="a\.css"/);
});

test('buildSrcdoc leaves an external reference it has no file for', () => {
  const files = { 'index.html': '<script src="https://example.test/x.js"></script><link rel="stylesheet" href="missing.css">' };
  assert.equal(buildSrcdoc(files), files['index.html']);
});

test('panelSnapshot reads each folder holding an index.html through fsOp', async () => {
  const tree = {
    '/workspace/panels': { dirs: ['a', 'b'], files: [] },
    '/workspace/panels/a': { dirs: [], files: ['index.html', 'a.css'] },
    '/workspace/panels/b': { dirs: [], files: ['notes.txt'] },
  };
  const contents = { '/workspace/panels/a/index.html': '<p>a</p>', '/workspace/panels/a/a.css': 'p{}', '/workspace/panels/b/notes.txt': 'n' };
  const fsOp = async ({ op, path }) => {
    if (op === 'exists') return { exists: path in tree };
    if (op === 'list') {
      const node = tree[path];
      return { entries: [...node.dirs.map((name) => name + '/'), ...node.files], kinds: [...node.dirs.map(() => 'directory'), ...node.files.map(() => 'file')] };
    }
    return { text: contents[path] };
  };
  const { panelSnapshot } = await import('../web/panel-host.js');
  assert.deepEqual(await panelSnapshot(fsOp), { a: { 'index.html': '<p>a</p>', 'a.css': 'p{}' } });
  assert.deepEqual(await panelSnapshot(async () => ({ exists: false })), {});
});

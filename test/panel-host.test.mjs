import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSrcdoc, isolatePanel, panelSnapshot } from '../web/panel-host.js';

const fakeFs = (tree, contents) => async ({ op, path }) => {
  if (op === 'exists') return { exists: path in tree };
  if (op === 'list') {
    const node = tree[path];
    return { entries: [...node.dirs.map((name) => name + '/'), ...node.files], kinds: [...node.dirs.map(() => 'directory'), ...node.files.map(() => 'file')] };
  }
  return { text: contents[path] };
};

test('buildSrcdoc inlines a stylesheet and a script that sit beside index.html', () => {
  const files = { 'index.html': '<link rel="stylesheet" href="a.css"><div id=x></div><script src="a.js"></script>', 'a.css': 'body{color:red}', 'a.js': 'document.title = "t"' };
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
  const fsOp = fakeFs(
    { '/workspace/panels': { dirs: ['a', 'b'], files: [] }, '/workspace/panels/a': { dirs: [], files: ['index.html', 'a.css'] }, '/workspace/panels/b': { dirs: [], files: ['notes.txt'] } },
    { '/workspace/panels/a/index.html': '<p>a</p>', '/workspace/panels/a/a.css': 'p{}', '/workspace/panels/b/notes.txt': 'n' },
  );
  assert.deepEqual(await panelSnapshot(fsOp), { a: { 'index.html': '<p>a</p>', 'a.css': 'p{}' } });
  assert.deepEqual(await panelSnapshot(async () => ({ exists: false })), {});
});

test('panelSnapshot mounts a flat panels/<name>.html and a folder with one other html file', async () => {
  const fsOp = fakeFs(
    { '/workspace/panels': { dirs: ['w'], files: ['flat.html', 'skip.txt'] }, '/workspace/panels/w': { dirs: [], files: ['weather.html', 'w.js'] } },
    { '/workspace/panels/flat.html': '<p>flat</p>', '/workspace/panels/w/weather.html': '<p>w</p>', '/workspace/panels/w/w.js': 'x' },
  );
  const panels = await panelSnapshot(fsOp);
  assert.deepEqual(Object.keys(panels).sort(), ['flat', 'w']);
  assert.equal(panels.flat['index.html'], '<p>flat</p>');
  assert.equal(panels.w['index.html'], '<p>w</p>');
});

test('a folder with two html files and no index.html is not mounted', async () => {
  const fsOp = fakeFs({ '/workspace/panels': { dirs: ['x'], files: [] }, '/workspace/panels/x': { dirs: [], files: ['a.html', 'b.html'] } }, { '/workspace/panels/x/a.html': 'a', '/workspace/panels/x/b.html': 'b' });
  assert.deepEqual(await panelSnapshot(fsOp), {});
});

test('isolatePanel puts the no-server guard before any panel script, whatever the markup starts with', () => {
  for (const html of ['<!doctype html><html><head><title>t</title></head><body><script>x()</script></body></html>', '<html><body><script>x()</script></body></html>', '<!doctype html><p>a</p><script>x()</script>', '<p>a</p><script>x()</script>']) {
    const doc = isolatePanel(html);
    assert.ok(doc.indexOf("connect-src 'none'") < doc.indexOf('x()'), html);
    assert.ok(doc.indexOf('WebSocket') < doc.indexOf('x()'), html);
    if (/^\s*<!doctype/i.test(html)) assert.match(doc, /^\s*<!doctype/i);
  }
});

test('the guard makes WebSocket and EventSource throw instead of reaching for a server', () => {
  const doc = isolatePanel('<p>a</p>');
  const body = doc.match(/<script>([\s\S]*?)<\/script>/)[1];
  const sandbox = {};
  new Function('window', body)(sandbox);
  assert.throws(() => new sandbox.WebSocket('/ws'), /no server/);
  assert.throws(() => new sandbox.EventSource('/events'), /no server/);
});

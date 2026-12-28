import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
import { start } from '../web/vendor/freddie/host.js';

const rooted = (root) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) });
};

const outcome = async (promise) => {
  try {
    const value = await promise;
    return { ok: true, operation: value.operation, before: value.before, after: value.after };
  } catch (error) {
    return { code: error.code, message: error.message };
  }
};

test('the page file system guards writes and edits and keeps line endings, as the local one does', async () => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-fs-'));
  mkdirSync(join(root, 'sub'));
  writeFileSync(join(root, 'b.txt'), 'x\nx\n');
  writeFileSync(join(root, 'c.txt'), 'l1\r\nl2\r\n');
  const freddie = await start({ host: { fsOp: rooted(root), bash: async () => ({ ok: true, exitCode: 0, output: '' }) }, gm: () => ({ model: 'm', provider: 'p', baseUrl: 'http://127.0.0.1:9/v1' }) });
  try {
    const { fs: page } = freddie.ctx;
    const at = (path) => page.resolve(path);
    const write = async (path, content, expected) => outcome(page.writeText(await at(path), content, expected));
    const edit = async (path, change, expected) => outcome(page.editText(await at(path), change, expected));
    assert.deepEqual(await write('a.txt', 'one\ntwo\n', { kind: 'createIfAbsent' }), { ok: true, operation: 'create', before: null, after: 'one\ntwo\n' });
    assert.deepEqual(await write('a.txt', 'x', { kind: 'createIfAbsent' }), { code: 'FS_NOT_OBSERVED', message: 'cannot overwrite existing "/workspace/a.txt" without reading it first' });
    assert.deepEqual(await write('none.txt', 'x', { kind: 'replaceIfVersion', version: 'v' }), { code: 'FS_STALE_VERSION', message: 'cannot write "/workspace/none.txt": file no longer exists' });
    assert.deepEqual(await write('a.txt', 'x', { kind: 'replaceIfVersion', version: 'v' }), { code: 'FS_STALE_VERSION', message: 'cannot write "/workspace/a.txt": file changed since it was read' });
    assert.deepEqual(await write('sub', 'x'), { code: 'FS_NOT_REGULAR_FILE', message: 'cannot write "/workspace/sub": not a regular file' });
    assert.deepEqual(await edit('a.txt', { oldString: 'two', newString: 'TWO' }), { ok: true, operation: undefined, before: 'one\ntwo\n', after: 'one\nTWO\n' });
    assert.deepEqual(await edit('zzz.txt', { oldString: 'a', newString: 'b' }), { code: 'FS_STALE_VERSION', message: 'cannot edit "/workspace/zzz.txt": file changed since it was read' });
    assert.deepEqual(await edit('sub', { oldString: 'a', newString: 'b' }), { code: 'FS_NOT_REGULAR_FILE', message: 'cannot edit "/workspace/sub": not a regular file' });
    assert.deepEqual(await edit('a.txt', { oldString: 'one', newString: 'x' }, { version: 'old' }), { code: 'FS_STALE_VERSION', message: 'cannot edit "/workspace/a.txt": file changed since it was read' });
    assert.deepEqual(await edit('a.txt', { oldString: 'qqq', newString: 'x' }), { code: 'FS_EDIT_NOT_FOUND', message: 'old_string was not found in "/workspace/a.txt"' });
    assert.deepEqual(await edit('b.txt', { oldString: 'x', newString: 'y' }), { code: 'FS_AMBIGUOUS_EDIT', message: 'old_string matched 2 times in "/workspace/b.txt"; provide a more specific old_string or set replace_all to true' });
    assert.equal((await edit('b.txt', { oldString: 'x', newString: 'y', replaceAll: true })).after, 'y\ny\n');
    assert.equal((await edit('c.txt', { oldString: 'l2', newString: 'L2' })).before, 'l1\nl2\n');
    assert.equal(readFileSync(join(root, 'c.txt'), 'utf8'), 'l1\r\nL2\r\n');
    const listed = await page.listDir(await at('/workspace'));
    assert.deepEqual(listed.map((entry) => [entry.name, entry.type]), [['a.txt', 'file'], ['b.txt', 'file'], ['c.txt', 'file'], ['sub', 'directory']]);
    assert.deepEqual(listed.map((entry) => entry.size), listed.map((entry) => (entry.type === 'file' ? statSync(join(root, entry.name)).size : undefined)));
    await assert.rejects(page.listDir(await at('a.txt')), { code: 'FS_NOT_DIRECTORY' });
    await assert.rejects(page.readText(await at('sub')), { code: 'FS_NOT_REGULAR_FILE' });
  } finally {
    await freddie.dispose();
  }
});

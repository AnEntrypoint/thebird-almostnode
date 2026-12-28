import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory } from './support/fake-opfs.mjs';

Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => fakeDirectory() }, configurable: true });
const shim = await import('../web/shims/fs.js');
const { createFiles } = await import('../web/opencode/files.js');
const { createProcesses, RIPGREP } = await import('../web/opencode/processes.js');

const text = (value) => new TextEncoder().encode(value);
const read = (bytes) => new TextDecoder().decode(bytes);
const O = { read: 0, write: 1, readWrite: 2, create: 0o100, exclusive: 0o200, truncate: 0o1000, append: 0o2000 };

test('opencode reads, writes and removes files of the page shell through its file operations', async () => {
  await shim.hydrate();
  shim.mkdirSync('/workspace', { recursive: true });
  const files = createFiles({ flush: async () => {} });
  const done = async (op, args, body) => {
    const reply = await files(op, args, body);
    assert.equal(reply.error, undefined, `${op}: ${reply.error?.message}`);
    return reply;
  };
  const fails = async (code, op, args) => assert.equal((await files(op, args)).error?.code, code, op);

  await done('mkdir', { path: '/workspace/a/b', recursive: true, mode: 0o777 });
  await done('writefile', { path: '/workspace/a/b/note.txt', flags: O.write | O.create | O.truncate, mode: 0o666 }, text('one\n'));
  await done('writefile', { path: '/workspace/a/b/note.txt', flags: O.write | O.create | O.append, mode: 0o666 }, text('two\n'));
  assert.equal(read((await done('readfile', { path: '/workspace/a/b/note.txt' })).body), 'one\ntwo\n');
  assert.equal(shim.readFileSync('/workspace/a/b/note.txt', 'utf8'), 'one\ntwo\n');
  await fails('EEXIST', 'open', { path: '/workspace/a/b/note.txt', flags: O.write | O.create | O.exclusive, mode: 0o666 });
  await fails('ENOENT', 'open', { path: '/workspace/a/none', flags: O.read });

  const fd = (await done('open', { path: '/workspace/a/b/note.txt', flags: O.readWrite })).result;
  assert.equal(read((await done('pread', { fd, length: 3, position: 4 })).body), 'two');
  await done('pwrite', { fd, position: 0 }, text('ONE'));
  assert.equal(read((await done('readall', { fd })).body), 'ONE\ntwo\n');
  await done('ftruncate', { fd, length: 3 });
  assert.equal((await done('fstat', { fd })).result[7], 3);
  await done('close', { fd });
  await fails('EBADF', 'pread', { fd, length: 1, position: 0 });

  await done('rename', { path: '/workspace/a/b/note.txt', to: '/workspace/a/note.txt' });
  assert.deepEqual((await done('readdir', { path: '/workspace/a', recursive: true })).result.map(([name]) => name).sort(), ['b', 'note.txt']);
  await fails('EISDIR', 'rm', { path: '/workspace/a', recursive: false, force: false });
  await done('rm', { path: '/workspace/a', recursive: true, force: false });
  await fails('ENOENT', 'stat', { path: '/workspace/a' });
});

test('opencode commands run in the page shell, with ripgrep options the built-in rg accepts', async () => {
  const lines = [];
  const events = [];
  const exec = async (line, options) => {
    lines.push([line, options.cwd, options.stdin]);
    return { stdout: 'out', stderr: '', exitCode: 0 };
  };
  const processes = createProcesses(() => exec, (message) => events.push(message));
  processes.spawn({ cid: 1, file: RIPGREP, args: ['--no-config', '--json', '--no-messages', '--', "it's", '.'], cwd: '/workspace', env: {}, input: false });
  processes.spawn({ cid: 2, file: '/usr/bin/cat', args: [], cwd: '/workspace', env: {}, input: true });
  processes.stdin({ cid: 2, chunk: text('piped') });
  processes['stdin-end']({ cid: 2 });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(lines, [[`'rg' '--json' '-e' 'it'\\''s' '.'`, '/workspace', ''], ["'cat'", '/workspace', 'piped']]);
  assert.deepEqual(events.filter((event) => event.cid === 1).map((event) => event.event), ['spawn', 'data', 'exit', 'close']);
  assert.equal(events.find((event) => event.event === 'exit').code, 0);
});

test('where shared memory is missing, the service worker carries a file request to the shell and its answer back', async (t) => {
  const { serveThebird } = await import('../web/thebird-sw-routes.js');
  const shell = new BroadcastChannel('thebird-opencode-fs:one');
  t.after(() => shell.close());
  shell.onmessage = ({ data: { id, call } }) => call && shell.postMessage({ id, reply: text(`answer to ${read(call)}`) });
  const response = await serveThebird(new Request('http://127.0.0.1/__thebird/opencode-fs/one', { method: 'POST', body: text('stat') }), 'opencode-fs/one', false);
  assert.equal(read(new Uint8Array(await response.arrayBuffer())), 'answer to stat');
});

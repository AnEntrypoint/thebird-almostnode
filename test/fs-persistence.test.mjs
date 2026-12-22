import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory } from './support/fake-opfs.mjs';
import { noticed } from '../web/save-notice.js';

let windows = 0;
const openWindow = async (opfs) => {
  windows += 1;
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
  const shim = await import(`../web/shims/fs.js?persistence=${windows}`);
  await shim.hydrate();
  return shim;
};

const refusing = (opfs, blocked) => {
  const wrap = (dir) => new Proxy(dir, { get: (target, name) => {
    if (name === 'getDirectoryHandle') return async (...args) => wrap(await target.getDirectoryHandle(...args));
    if (name === 'getFileHandle') return async (file, options) => {
      if (options?.create && blocked.has(file)) throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
      return target.getFileHandle(file, options);
    };
    return target[name];
  } });
  return wrap(opfs);
};

test('names the browser refuses or changes (a backslash, bytes that are not UTF-8, the escape itself) come back after a reload', async () => {
  const opfs = fakeDirectory();
  const first = await openWindow(opfs);
  const names = ['a\\b', 'x\udcffy', 'x\udcfey', '\uf05c', '\uf05c005c', 'plain', 'café', '😀'];
  first.mkdirSync('/workspace/dir\\\udc80', { recursive: true });
  for (const [at, name] of names.entries()) first.writeFileSync(`/workspace/dir\\\udc80/${name}`, String(at));
  await first.flushFs();
  const second = await openWindow(opfs);
  assert.deepEqual(second.readdirSync('/workspace'), ['dir\\\udc80']);
  assert.deepEqual(second.readdirSync('/workspace/dir\\\udc80'), [...names].sort());
  for (const [at, name] of names.entries()) assert.equal(second.readFileSync(`/workspace/dir\\\udc80/${name}`, 'utf8'), String(at));
  second.unlinkSync('/workspace/dir\\\udc80/a\\b');
  await second.flushFs();
  assert.equal((await openWindow(opfs)).existsSync('/workspace/dir\\\udc80/a\\b'), false);
});

test('a file replaced by a directory, and a directory replaced by a file, are saved as what they are now', async () => {
  const opfs = fakeDirectory();
  const first = await openWindow(opfs);
  first.mkdirSync('/workspace/d/deep', { recursive: true });
  first.writeFileSync('/workspace/d/deep/x', 'in');
  first.writeFileSync('/workspace/f', 'file');
  await first.flushFs();
  first.rmSync('/workspace/d', { recursive: true });
  first.writeFileSync('/workspace/d', 'now a file');
  first.unlinkSync('/workspace/f');
  first.mkdirSync('/workspace/f');
  first.writeFileSync('/workspace/f/inside', 'q');
  first.writeFileSync('/workspace/later', 'z');
  await first.flushFs();
  const second = await openWindow(opfs);
  assert.equal(second.readFileSync('/workspace/d', 'utf8'), 'now a file');
  assert.equal(second.readFileSync('/workspace/f/inside', 'utf8'), 'q');
  assert.equal(second.readFileSync('/workspace/later', 'utf8'), 'z');
});

test('a file the storage refuses does not stop the others, is reported, and is saved by the next flush that can', async () => {
  const opfs = fakeDirectory();
  const blocked = new Set(['big', 'big2']);
  const first = await openWindow(refusing(opfs, blocked));
  first.mkdirSync('/workspace');
  for (const name of ['before', 'big', 'after']) first.writeFileSync(`/workspace/${name}`, name);
  await assert.rejects(first.flushFs(), { message: "/workspace/big is not saved in the browser's storage yet and would be lost by a reload (The quota has been exceeded.); the next command tries again" });
  assert.deepEqual((await openWindow(opfs)).readdirSync('/workspace'), ['after', 'before']);
  first.writeFileSync('/workspace/big2', 'x');
  await assert.rejects(first.flushFs(), { message: "2 files are not saved in the browser's storage yet and would be lost by a reload (/workspace/big: The quota has been exceeded.); the next command tries again" });
  blocked.clear();
  await first.flushFs();
  assert.deepEqual((await openWindow(opfs)).readdirSync('/workspace'), ['after', 'before', 'big', 'big2']);
});

test('flushes that overlap run one after the other, so the last state is the one on disk', async () => {
  const opfs = fakeDirectory();
  const first = await openWindow(opfs);
  first.mkdirSync('/workspace');
  const flushes = [];
  for (let at = 0; at < 20; at++) {
    first.writeFileSync('/workspace/f', String(at));
    flushes.push(first.flushFs());
    first.unlinkSync('/workspace/f');
    flushes.push(first.flushFs());
  }
  first.writeFileSync('/workspace/g', 'kept');
  await Promise.all([...flushes, first.flushFs()]);
  assert.deepEqual((await openWindow(opfs)).readdirSync('/workspace'), ['g']);
});

test('a command keeps its output and exit status when the storage refuses a file, and says so', async () => {
  const told = [];
  const refuse = async () => {
    throw new Error('disk full');
  };
  const run = noticed(refuse, async (text) => ({ output: text, exitCode: 3 }), (notice) => told.push(notice));
  assert.deepEqual(await run('done'), { output: 'done\nthebird: disk full\n', exitCode: 3 });
  assert.deepEqual(await run(''), { output: 'thebird: disk full\n', exitCode: 3 });
  assert.deepEqual(told, ['thebird: disk full\n', 'thebird: disk full\n']);
  assert.deepEqual(await noticed(async () => {}, async () => ({ output: 'x', exitCode: 0 }))(), { output: 'x', exitCode: 0 });
  await assert.rejects(noticed(refuse, async () => {
    throw new Error('the command itself');
  })(), { message: 'the command itself' });
});

test('a name longer than 255 bytes is refused, as Linux refuses it', async () => {
  const fs = await openWindow(fakeDirectory());
  fs.mkdirSync('/workspace');
  fs.writeFileSync(`/workspace/${'x'.repeat(255)}`, 'fits');
  fs.writeFileSync(`/workspace/${'\udcff'.repeat(255)}`, 'fits');
  for (const name of ['x'.repeat(256), 'é'.repeat(128)]) {
    assert.throws(() => fs.writeFileSync(`/workspace/${name}`, ''), { code: 'ENAMETOOLONG' });
    assert.throws(() => fs.mkdirSync(`/workspace/${name}`), { code: 'ENAMETOOLONG' });
    assert.throws(() => fs.statSync(`/workspace/${name}`), { code: 'ENAMETOOLONG' });
    assert.equal(fs.existsSync(`/workspace/${name}`), false);
  }
});

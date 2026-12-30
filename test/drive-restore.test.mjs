import assert from 'node:assert/strict';
import { readFileSync as readReal } from 'node:fs';
import { test } from 'node:test';
import { existsSync, readFileSync, rmSync, writeFileSync } from './support/drive-disk.mjs';
import { until, wait } from './support/drive-sandbox.mjs';
import { connected } from './support/drive-service.mjs';
import { createFakeDrive } from './support/fake-drive.mjs';

const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? { ok: true, text: async () => readReal(new URL(url), 'utf8') } : realFetch(url));
const { exportSandbox, importSandbox, readSandbox } = await import('../web/sandbox-archive.js');
const { whileRestoring } = await import('../web/drive/restore.js');

test('restoring an export deletes nothing on Google Drive, neither while it runs nor after', async (t) => {
  const drive = createFakeDrive();
  const straight = drive.fetch;
  let slow = 0;
  drive.fetch = async (url, ...how) => {
    if (slow && String(url).includes('/upload/')) await wait(slow);
    return straight(url, ...how);
  };
  const one = await connected(t, drive, { home: '', watchMs: 20 });
  const saved = () => drive.tree('thebird/default');
  writeFileSync('/workspace/a.txt', 'first');
  writeFileSync('/workspace/gone.txt', 'gone');
  await until(() => saved()['a.txt'] === 'first' && saved()['gone.txt'] === 'gone', () => one.status().line);
  const exported = await exportSandbox();
  const { members } = await readSandbox(exported.bytes);
  assert.equal(members.some(({ path }) => path.includes('.thebird')), false);

  writeFileSync('/workspace/a.txt', 'second');
  writeFileSync('/workspace/later.txt', 'later');
  rmSync('/workspace/gone.txt');
  await until(() => saved()['a.txt'] === 'second' && saved()['later.txt'] === 'later' && !('gone.txt' in saved()), () => JSON.stringify(saved()));

  slow = 1500;
  writeFileSync('/workspace/slow.txt', 'slow');
  await until(() => one.service.engine.busy.size > 0, () => one.status().line);
  await importSandbox(exported.bytes);
  await until(() => existsSync('/workspace/later.txt') && saved()['gone.txt'] === 'gone' && Object.keys(saved()).some((name) => name.startsWith('a (from this sandbox')), () => JSON.stringify(saved()));
  await one.says(/^Everything is saved/);
  slow = 0;
  const after = saved();
  assert.deepEqual([after['a.txt'], after['later.txt'], after['gone.txt']], ['second', 'later', 'gone']);
  const [copy] = Object.keys(after).filter((name) => name.startsWith('a (from this sandbox'));
  assert.equal(after[copy], 'first');
  assert.equal(readFileSync('/workspace/a.txt', 'utf8'), 'second');

  await whileRestoring(async () => {
    rmSync('/workspace/later.txt');
    await wait(900);
    assert.equal(saved()['later.txt'], 'later');
    writeFileSync('/workspace/later.txt', 'later');
  });
  await one.says(/^Everything is saved/);
  await wait(600);
  assert.equal(saved()['later.txt'], 'later');
});

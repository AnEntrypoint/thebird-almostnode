import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachFolder, detachFolder, flushFs, listFolders, MOUNT } from '../web/shims/fs.js';
import { saveFolder } from '../web/shims/folder-store.js';
import { memoryDirectory } from '../web/freddie/memory-directory.js';
import { existsSync, mkdirSync, readFileSync, rmSync, sandboxHome, writeFileSync } from './support/drive-disk.mjs';
import { treeOf, until, wait } from './support/drive-sandbox.mjs';
import { connected, SEED, start } from './support/drive-service.mjs';
import { createFakeDrive } from './support/fake-drive.mjs';

test('without a client the panel says what is missing, and a person can enter their own', async (t) => {
  const drive = createFakeDrive();
  const { status, act } = await start(t, drive, { site: null });
  const { line, level, phase, items } = status();
  assert.equal(line, 'Your files are only in this browser: Google Drive is not set up yet.');
  assert.equal(level, 'attention');
  assert.equal(phase, 'no-client');
  assert.deepEqual(items.map(({ label }) => label), ['Files', 'Browser storage', 'Internet', 'AI']);
  await assert.rejects(act('client', { id: 'nonsense', secret: 'x' }), /apps\.googleusercontent\.com/);
  await assert.rejects(act('client', { id: 'mine.apps.googleusercontent.com', secret: '' }), /client secret/);
  await assert.rejects(act('connect'), /client ID/);
  await act('client', { id: 'mine.apps.googleusercontent.com', secret: 'made-up-secret' });
  assert.equal(status().phase, 'signed-out');
  assert.equal(status().ownClient, true);
  assert.equal(JSON.stringify(status()).includes('made-up-secret'), false);
  await act('forget-client');
  assert.equal(status().phase, 'no-client');
});

test('connecting takes one code, saves everything, and a new browser brings all of it back', async (t) => {
  const drive = createFakeDrive();
  const one = await start(t, drive);
  writeFileSync(`${one.root}/a.txt`, 'a');
  writeFileSync(`${one.root}/package.json`, '{"name":"mine"}\n');
  await one.act('connect');
  const { code, line } = one.status();
  assert.deepEqual([code.code, code.url, line], ['GQVQ-JKEC', 'https://www.google.com/device', "Enter the code GQVQ-JKEC on Google's page to connect."]);
  drive.allowed = true;
  await one.says(/^Everything is saved to Google Drive\.$/);
  assert.equal(drive.tree('thebird/default')['a.txt'], 'a');
  assert.equal(one.status().about.mail, 'person@example.com');

  const two = await start(t, drive);
  await two.act('connect');
  await two.says(/^Everything is saved/);
  assert.deepEqual(await treeOf(two.root), { 'a.txt': 'a', 'package.json': '{"name":"mine"}\n' });
  assert.deepEqual(two.status().conflicts, []);

  const three = await start(t, drive);
  writeFileSync(`${three.root}/b.txt`, 'b');
  await three.act('connect');
  await three.says(/Choose what to open/);
  const { sandboxes } = three.status();
  assert.deepEqual(sandboxes.map(({ name }) => name), ['default']);
  await three.act('open', { id: sandboxes[0].id });
  await until(() => existsSync(`${two.root}/b.txt`) && two.read('b.txt') === 'b', () => three.status().line);
});

test('a reload goes on where it was, without a new code', async (t) => {
  const drive = createFakeDrive();
  const one = await connected(t, drive);
  writeFileSync(`${one.root}/a.txt`, 'a');
  await until(() => drive.tree('thebird/default')['a.txt'] === 'a', () => one.status().line);
  await one.stop();
  const uploaded = drive.requests.filter(({ url }) => url.includes('/upload/')).length;
  const again = await start(t, drive, { home: one.home });
  await again.says(/^Everything is saved to Google Drive\.$/);
  assert.equal(again.status().phase, 'on');
  assert.equal(drive.requests.filter(({ url }) => url.includes('/upload/')).length, uploaded);
  writeFileSync(`${again.root}/b.txt`, 'b');
  await until(() => drive.tree('thebird/default')['b.txt'] === 'b', () => again.status().line);
});

test('the bottom line follows what happens, live', async (t) => {
  const drive = createFakeDrive();
  const { root, act, says, status, lines } = await connected(t, drive);
  drive.offline = true;
  writeFileSync(`${root}/a.txt`, 'a');
  writeFileSync(`${root}/b.txt`, 'b');
  await until(() => lines.includes('2 files are waiting: you are offline.'), () => lines.join(' | '));
  drive.offline = false;
  await act('resume');
  await says(/^Everything is saved to Google Drive\.$/);

  drive.latency = 250;
  writeFileSync(`${root}/c.txt`, 'c');
  await says(/^Saving 1 file/);
  while (!drive.find('thebird/default/c.txt')) await new Promise((resolve) => setTimeout(resolve, 20));
  await says(/^Everything is saved to Google Drive\.$/);
  drive.latency = 0;

  await act('pause');
  writeFileSync(`${root}/c.txt`, 'changed');
  await says(/^Saving is paused\./);
  assert.equal(drive.find('thebird/default/c.txt').bytes.toString(), 'c');
  await act('go-on');
  await until(() => drive.find('thebird/default/c.txt').bytes.toString() === 'changed', () => status().line);
  await says(/^Everything is saved/);
  await act('disconnect');
  assert.equal(status().phase, 'signed-out');
  assert.equal(readFileSync(`${root}/a.txt`, 'utf8'), 'a');
});

test('files that a person picked on Google Drive arrive in the sandbox', async (t) => {
  const drive = createFakeDrive();
  const { root, act } = await connected(t, drive);
  const { id } = drive.write('Reports/report.csv', '1,2');
  await act('pick', { ids: [id] });
  await until(() => existsSync(`${root}/report.csv`), () => JSON.stringify(drive.tree('thebird')));
  assert.equal(drive.find('Reports/report.csv').id, id);
});

test('an old large file can leave the browser and is brought back on request', async (t) => {
  const drive = createFakeDrive();
  const { root, act, status } = await connected(t, drive);
  drive.write('thebird/default/old.bin', 'x'.repeat(2 * 1024 ** 2), new Date(Date.now() - 90 * 86_400_000));
  await until(() => existsSync(`${root}/old.bin`), () => status().line);
  assert.equal(status().days, 0);
  assert.equal(status().archived.count, 0);
  await act('days', { days: '30' });
  assert.equal(status().days, 30);
  await until(() => !status().transfers.length, () => status().line);
  assert.deepEqual(await act('tidy'), { freed: 2 * 1024 ** 2 });
  await until(() => status().archived.count === 1, () => JSON.stringify(status().archived));
  assert.equal(existsSync(`${root}/old.bin`), false);
  await act('fetch', { id: status().archived.list[0].id });
  assert.equal(readFileSync(`${root}/old.bin`, 'utf8').length, 2 * 1024 ** 2);
});

test('a change made on Google Drive is noticed long before the slow look at everything', async (t) => {
  const drive = createFakeDrive();
  const { root } = await connected(t, drive, { watchMs: 50, engineOptions: { pollMs: 300_000 } });
  drive.write('thebird/default/from-there.txt', 'there');
  await until(() => existsSync(`${root}/from-there.txt`), () => 'the file did not arrive', 8000);
});

test('a sandbox whose files were erased beside what is known about Google Drive gets them back, and nothing is deleted there', async (t) => {
  const drive = createFakeDrive();
  const home = sandboxHome();
  const one = await connected(t, drive, { home });
  writeFileSync(`${one.root}/a.txt`, 'a');
  await until(() => drive.tree('thebird/default')['a.txt'] === 'a', () => one.status().line);
  await one.stop();
  rmSync(one.root, { recursive: true, force: true });
  await flushFs();

  drive.offline = true;
  const two = await start(t, drive, { home, watchMs: 50 });
  await wait(300);
  drive.offline = false;
  await until(() => existsSync(`${two.root}/a.txt`), () => two.status().line);
  await two.says(/^Everything is saved to Google Drive\.$/);
  assert.deepEqual(Object.keys(drive.tree('thebird/default')).sort(), ['a.txt', 'package.json']);
  assert.deepEqual(Object.keys(await treeOf(two.root)).sort(), ['a.txt', 'package.json']);
});

test('a folder connected from the computer is not saved to Google Drive, and nothing from there is put into it', async (t) => {
  const drive = createFakeDrive();
  const one = await connected(t, drive, { watchMs: 50 });
  const saved = () => drive.tree('thebird/default');
  writeFileSync(`${one.root}/a.txt`, 'a');
  await until(() => saved()['a.txt'] === 'a', () => one.status().line);

  const computer = memoryDirectory();
  const own = await (await computer.getFileHandle('private.txt', { create: true })).createWritable();
  await own.write('private');
  await own.close();
  const onComputer = async () => {
    const names = [];
    for await (const name of computer.keys()) names.push(name);
    return names.sort();
  };
  await attachFolder(`${one.root}/site`, computer);
  writeFileSync(`${one.root}/site/made-here.txt`, 'made');
  drive.write('thebird/default/site/from-drive.txt', 'from drive');
  drive.move('thebird/default/a.txt', 'thebird/default/site');
  writeFileSync(`${one.root}/b.txt`, 'b');
  await until(() => saved()['b.txt'] === 'b' && saved()['a.txt'] === 'a', () => JSON.stringify(saved()));
  await wait(600);
  await flushFs();
  assert.deepEqual(saved(), { 'a.txt': 'a', 'b.txt': 'b', 'package.json': SEED, 'site/a.txt': 'a', 'site/from-drive.txt': 'from drive' });
  assert.deepEqual(await onComputer(), ['made-here.txt', 'private.txt']);
  assert.equal(one.read('a.txt'), 'a');
  assert.deepEqual(one.status().problems, []);

  const asleep = `${one.root}/asleep`;
  await saveFolder(MOUNT, asleep, Object.assign(memoryDirectory(), { queryPermission: async () => 'prompt' }));
  const windows = new BroadcastChannel(`thebird-fs:${MOUNT}`);
  t.after(() => windows.close());
  windows.postMessage([{ op: 'folders' }]);
  await until(() => listFolders().some(({ path }) => path === asleep), () => 'the folder was not held');
  drive.write('thebird/default/asleep/there.txt', 'there');
  drive.write('thebird/default/c.txt', 'c');
  await until(() => existsSync(`${one.root}/c.txt`), () => one.status().line);
  await wait(300);
  assert.equal(existsSync(asleep), false);
  await detachFolder(asleep);

  await detachFolder(`${one.root}/site`);
  await until(() => existsSync(`${one.root}/site/from-drive.txt`) && existsSync(`${asleep}/there.txt`), () => one.status().line);
  assert.deepEqual(await onComputer(), ['made-here.txt', 'private.txt']);
  assert.equal(saved()['site/private.txt'], undefined);
  assert.equal(saved()['site/made-here.txt'], undefined);
});

test('a saved folder holding a connected folder, trashed on Google Drive, leaves the computer folder where it is', async (t) => {
  const drive = createFakeDrive();
  const one = await connected(t, drive, { watchMs: 50 });
  mkdirSync(`${one.root}/proj`);
  writeFileSync(`${one.root}/proj/a.txt`, 'a');
  await until(() => drive.tree('thebird/default')['proj/a.txt'] === 'a', () => one.status().line);
  const computer = memoryDirectory();
  const own = await (await computer.getFileHandle('private.txt', { create: true })).createWritable();
  await own.write('private');
  await own.close();
  await attachFolder(`${one.root}/proj/ext`, computer);
  t.after(() => detachFolder(`${one.root}/proj/ext`));
  drive.trash('thebird/default/proj');
  await until(() => one.status().problems.length > 0, () => one.status().line);
  assert.equal(one.read('proj/ext/private.txt'), 'private');
  assert.equal(one.read('proj/a.txt'), 'a');
  assert.equal((await (await computer.getFileHandle('private.txt')).getFile()).size, 7);
});

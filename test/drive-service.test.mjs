import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/drive-archive.mjs';
import { until } from './support/drive-sandbox.mjs';
import { createFakeDrive } from './support/fake-drive.mjs';
import { serve } from '../guest/drive/main.js';
import { createService } from '../guest/drive/service.js';

const start = async (t, drive, { site = { id: 'test.apps.googleusercontent.com' }, page = {}, engineOptions } = {}) => {
  const folder = await mkdtemp(join(tmpdir(), 'thebird-drive-service-'));
  await mkdir(join(folder, 'workspace'));
  await mkdir(join(folder, 'home'));
  const said = {};
  const service = createService({ root: join(folder, 'workspace'), home: join(folder, 'home'), state: join(folder, 'state'), working: join(folder, 'working'), fetch: drive.fetch, watchPage({ heard }) {
    said.page = (more) => heard({ online: true, sandbox: 'default', ...page, ...more });
    said.page();
    return () => {};
  }, lookAtAi: async () => ({ label: 'AI', value: 'Not started', level: 'attention' }), site, engineOptions: { pollMs: 100, quietMs: 50, ...engineOptions } });
  const server = serve(service).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    server.closeAllConnections();
    await service.stop();
    await rm(folder, { recursive: true, force: true });
  });
  await service.start();
  const status = async () => (await fetch(`${url}/status.json`)).json();
  const act = async (name, options) => (await fetch(`${url}/do`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, ...options }) })).json();
  const says = (line) => until(async () => line.test((await status()).line), () => service.status().line);
  return { folder, service, url, status, act, says, said };
};

test('without a client the page says what is missing, and a person can enter their own', async (t) => {
  const drive = createFakeDrive();
  const { status, act } = await start(t, drive, { site: null });
  const { line, level, phase, items } = await status();
  assert.equal(line, 'Your files are only in this browser: Google Drive is not set up for this site yet.');
  assert.equal(level, 'attention');
  assert.equal(phase, 'no-client');
  assert.deepEqual(items.map(({ label }) => label), ['Files', 'Disk space', 'Internet', 'AI']);
  assert.match((await act('client', { id: 'nonsense', secret: 'x' })).error, /apps\.googleusercontent\.com/);
  assert.equal((await act('client', { id: 'mine.apps.googleusercontent.com', secret: 'x' })).ok, true);
  assert.equal((await status()).phase, 'signed-out');
  assert.equal(JSON.stringify(await status()).includes('"x"'), false);
});

test('connecting takes one code, saves everything, and a new machine brings all of it back with one click', async (t) => {
  const drive = createFakeDrive();
  const one = await start(t, drive);
  await writeFile(join(one.folder, 'workspace/a.txt'), 'a');
  await writeFile(join(one.folder, 'home/.gitconfig'), '[user]\n');
  await mkdir(join(one.folder, 'home/.cache'));
  await writeFile(join(one.folder, 'home/.cache/big'), 'x');
  assert.equal((await one.act('connect')).ok, true);
  const { code, line } = await one.status();
  assert.deepEqual([code.code, code.url, line], ['GQVQ-JKEC', 'https://www.google.com/device', "Enter the code GQVQ-JKEC on Google's page to connect."]);
  drive.allowed = true;
  await one.says(/^Everything is saved to Google Drive\.$/);
  assert.equal(drive.tree('thebird/default')['a.txt'], 'a');
  assert.equal((await one.status()).about.mail, 'person@example.com');
  await until(async () => (await one.status()).home, () => JSON.stringify(Object.keys(drive.tree('thebird/default'))));

  const two = await start(t, drive);
  await two.act('connect');
  await two.says(/^Everything is saved/);
  assert.equal(await readFile(join(two.folder, 'workspace/a.txt'), 'utf8'), 'a');
  assert.equal(await readFile(join(two.folder, 'home/.gitconfig'), 'utf8'), '[user]\n');
  await assert.rejects(readFile(join(two.folder, 'home/.cache/big')), { code: 'ENOENT' });
  assert.deepEqual(Object.keys(drive.tree('thebird/default')).sort(), ['Settings and history of the programs.tgz', 'a.txt']);

  const three = await start(t, drive);
  await writeFile(join(three.folder, 'workspace/b.txt'), 'b');
  await three.act('connect');
  await three.says(/Choose what to open/);
  const { sandboxes } = await three.status();
  assert.deepEqual(sandboxes.map(({ name }) => name), ['default']);
  assert.equal((await three.act('open', { id: sandboxes[0].id })).ok, true);
  await until(() => readFile(join(two.folder, 'workspace/b.txt'), 'utf8').catch(() => false), () => three.service.status().line);
});

test('the bottom line follows what happens, live', async (t) => {
  const drive = createFakeDrive();
  const { folder, url, act, says, status } = await start(t, drive);
  await act('connect');
  drive.allowed = true;
  await says(/^Everything is saved/);
  const lines = [];
  const stop = new AbortController();
  t.after(() => stop.abort());
  const { body, headers } = await fetch(`${url}/events`, { signal: stop.signal });
  assert.equal(headers.get('content-type'), 'text/event-stream');
  const reading = (async () => {
    for await (const text of body.pipeThrough(new TextDecoderStream())) for (const [, line] of text.matchAll(/^data: \{"line":"([^"]*)"/gm)) if (lines.at(-1) !== line) lines.push(line);
  })().catch(() => {});
  drive.offline = true;
  await writeFile(join(folder, 'workspace/a.txt'), 'a');
  await writeFile(join(folder, 'workspace/b.txt'), 'b');
  await until(() => lines.includes('2 files are waiting: you are offline.'), () => lines.join(' | '));
  drive.offline = false;
  await act('resume');
  await says(/^Everything is saved to Google Drive\.$/);

  drive.latency = 250;
  await writeFile(join(folder, 'workspace/c.txt'), 'c');
  await says(/^Saving 1 file/);
  while (!drive.find('thebird/default/c.txt')) assert.match((await status()).line, /^Saving 1 file to Google Drive\.$/);
  await says(/^Everything is saved to Google Drive\.$/);
  drive.latency = 0;

  await act('pause');
  await writeFile(join(folder, 'workspace/c.txt'), 'c');
  await says(/^Saving is paused\./);
  await act('go-on');
  await says(/^Everything is saved/);
  await until(() => lines.at(-1) === 'Everything is saved to Google Drive.', () => lines.join(' | '));
  await act('disconnect');
  assert.equal((await status()).phase, 'signed-out');
  stop.abort();
  await reading;
});

test('files that a person picked on Google Drive arrive in the sandbox', async (t) => {
  const drive = createFakeDrive();
  const { folder, act, says } = await start(t, drive);
  await act('connect');
  drive.allowed = true;
  await says(/^Everything is saved/);
  const { id } = drive.write('Reports/report.csv', '1,2');
  assert.equal((await act('pick', { ids: [id] })).ok, true);
  await until(() => readFile(join(folder, 'workspace/report.csv'), 'utf8').catch(() => false), () => JSON.stringify(drive.tree('thebird')));
  assert.equal(drive.find('Reports/report.csv').id, id);
});

test('one file says that something is still unsaved, as long as it can be saved now', async (t) => {
  const drive = createFakeDrive();
  const { folder, act, says, said, status } = await start(t, drive, { engineOptions: { quietMs: 1500 } });
  const working = () => existsSync(join(folder, 'working'));
  await act('connect');
  drive.allowed = true;
  await says(/^Everything is saved/);
  await until(() => !working(), () => 'it is there');
  await writeFile(join(folder, 'workspace/a.txt'), 'a');
  await until(working, () => 'it is not there', 1000);
  assert.equal(drive.find('thebird/default/a.txt'), undefined);
  while (!drive.find('thebird/default/a.txt')) {
    assert.equal(working(), true);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await until(() => !working(), () => 'it is there');
  await writeFile(join(folder, 'workspace/b.txt'), 'b');
  await until(working, () => 'it is not there', 1000);
  said.page({ online: false });
  assert.equal(working(), false);
  said.page();
  assert.equal(working(), true);
  drive.intercept = (url, { method }) => (method === 'GET' || url.pathname === '/token' ? null : new Response('{}', { status: 400 }));
  await writeFile(join(folder, 'workspace/c.txt'), 'c');
  await until(async () => (await status()).problems.length > 0, () => 'no problem');
  assert.equal(working(), true);
  drive.intercept = null;
  await until(() => !working(), () => 'it is there');
  assert.equal(drive.find('thebird/default/c.txt').bytes.toString(), 'c');
  await writeFile(join(folder, 'workspace/d.txt'), 'd');
  await until(working, () => 'it is not there', 1000);
  await act('pause');
  assert.equal(working(), false);
});

test('the settings of the programs are saved when the page is hidden', async (t) => {
  const drive = createFakeDrive();
  const { folder, act, says, said } = await start(t, drive);
  await act('connect');
  drive.allowed = true;
  await says(/^Everything is saved/);
  const saved = () => drive.find('thebird/default/Settings and history of the programs.tgz')?.headRevisionId;
  await until(saved, () => 'the first time');
  const before = saved();
  await writeFile(join(folder, 'home/.bash_history'), 'ls\n');
  said.page({ hidden: true });
  await until(() => saved() !== before, () => 'the second time');
});

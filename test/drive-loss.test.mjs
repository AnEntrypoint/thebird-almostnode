import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createHome } from '../guest/drive/home.js';
import { openSandbox, until, wait } from './support/drive-sandbox.mjs';
import { createFakeDrive } from './support/fake-drive.mjs';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: cwd } }).trim();
const put = (box, path, content) => {
  mkdirSync(join(box.path(path), '..'), { recursive: true });
  writeFileSync(box.path(path), content);
};
const passed = (how) => ({ ...how, headers: Object.fromEntries(how.headers) });
const hiding = (drive, hidden) => {
  const hide = drive.intercept = async (url, how) => {
    if (how.method !== 'GET' || url.searchParams.get('alt') || /files\/./.test(url.pathname)) return undefined;
    drive.intercept = null;
    const news = await (await drive.fetch(url, passed(how))).json();
    drive.intercept = hide;
    if (news.changes?.some(({ fileId }) => hidden.includes(fileId))) return Response.json({ changes: [], newStartPageToken: url.searchParams.get('pageToken') });
    return Response.json({ ...news, ...(news.files ? { files: news.files.filter(({ id }) => !hidden.includes(id)) } : {}) });
  };
};

test('a folder that cannot be read, is left out or holds a Python environment takes nothing off Google Drive', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const two = await openSandbox(t, drive);
  for (const path of ['a/1', 'z/2', 'thesis/text', 'p/data/measured.csv']) put(box, path, path);
  git(box.path('p'), 'init', '-q');
  await until(() => existsSync(two.path('p/data/measured.csv')) && drive.find('thebird/box/z/2'), box.describe);
  put(box, 'p/.gitignore', 'data/\n');
  put(box, 'thesis/pyvenv.cfg', 'home = /usr/bin');
  await until(() => drive.find('thebird/box/p/.gitignore'), box.describe);
  await box.stop();
  for (let i = 0; i < 9; i += 1) {
    mkdirSync(box.path(`b${i}/objects/pack`), { recursive: true });
    for (const name of ['HEAD', 'refs']) put(box, `b${i}/${name}`, 'not a repository');
  }
  const again = await openSandbox(t, drive, { home: box.home });
  await until(() => drive.find('thebird/box/b8/HEAD'), again.describe);
  await wait(300);
  for (const path of ['a/1', 'z/2', 'thesis/text', 'p/data/measured.csv']) {
    assert.equal(again.remote()[path], path);
    assert.equal(readFileSync(two.path(path), 'utf8'), path);
  }
  assert.deepEqual(again.engine.left(), ['p/data']);
});

test('a file rewritten with its old size and time is sent, and a link replaced by a file arrives as a file', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const two = await openSandbox(t, drive);
  const at = new Date('1985-10-26T08:15:00Z');
  const write = (content) => {
    put(box, 'package.json', content);
    utimesSync(box.path('package.json'), at, at);
  };
  write('version 1.0.0');
  symlinkSync('target', box.path('link'));
  await until(() => lstatSync(two.path('link'), { throwIfNoEntry: false }) && existsSync(two.path('package.json')), two.describe);
  write('version 1.0.1');
  rmSync(box.path('link'));
  writeFileSync(box.path('link'), 'a letter');
  await until(() => readFileSync(two.path('package.json'), 'utf8') === 'version 1.0.1' && lstatSync(two.path('link')).isFile(), two.describe);
  assert.equal(readFileSync(two.path('link'), 'utf8'), 'a letter');
});

test('a lost answer and a lost session leave one file with one version', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const once = (method, act) => {
    drive.intercept = async (url, how) => {
      if (how.method !== method || !url.pathname.startsWith('/upload/')) return undefined;
      drive.intercept = null;
      await drive.fetch(url, passed(how));
      return act();
    };
    return until(() => !drive.intercept, box.describe);
  };
  const lost = () => { throw new TypeError('the answer was lost'); };
  writeFileSync(box.path('a.txt'), 'one');
  await once('POST', () => new Response('{"error":{"errors":[{"reason":"backendError"}]}}', { status: 500 }));
  await box.same();
  writeFileSync(box.path('a.txt'), 'two');
  await once('PATCH', () => {
    writeFileSync(box.path('a.txt'), 'three');
    lost();
  });
  await until(() => box.remote()['a.txt'] === 'three', box.describe);
  const big = randomBytes(20e6);
  writeFileSync(box.path('a.txt'), big);
  await once('PUT', () => {
    drive.uploads.clear();
    lost();
  });
  await until(() => drive.find('thebird/box/a.txt').bytes.equals(big), box.describe);
  await box.same();
  assert.deepEqual(readdirSync(box.root).filter((name) => name !== '.thebird-drive'), ['a.txt']);
  assert.equal([...drive.files.values()].filter(({ bytes }) => bytes).length, 1);
});

test('a file whose folder is moved while it is sent arrives in the new place', async (t) => {
  const drive = createFakeDrive();
  drive.grain = 1;
  const box = await openSandbox(t, drive, { small: 1, chunk: 8 });
  put(box, 'one/other', '');
  await box.same();
  drive.intercept = (url, { method }) => (method === 'PUT' && drive.uploads.size && [...drive.uploads.values()].some(({ size }) => size) ? drive.offline = true : null) && undefined;
  put(box, 'one/large', 'a text that is sent in several parts');
  await until(() => drive.offline, box.describe);
  renameSync(box.path('one'), box.path('two'));
  put(box, 'one/more', '');
  drive.intercept = null;
  drive.offline = false;
  await until(() => box.remote()['two/large'], box.describe);
  await box.same();
  assert.deepEqual(Object.keys(await box.local()).sort(), ['one/more', 'two/large', 'two/other']);
});

test('a file changed and moved while Google Drive is full does not come back at its old place', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  put(box, 'one', 'first');
  await box.same();
  drive.limit = 0;
  put(box, 'one', 'second');
  await until(() => box.engine.state.full, box.describe);
  renameSync(box.path('one'), box.path('two'));
  await until(() => !box.remote().one, box.describe);
  drive.limit = Infinity;
  await box.engine.resume();
  await until(() => box.remote().two, box.describe);
  await wait(400);
  await box.same();
  assert.deepEqual(await box.local(), { two: 'second' });
});

test('a file changed on Google Drive and a folder put in its place here both stay, in both directions', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  put(box, 'file', 'first');
  put(box, 'folder/a', 'first');
  await box.same();
  drive.offline = true;
  await until(() => box.engine.state.online === false, box.describe);
  for (const path of ['file', 'folder']) rmSync(box.path(path), { recursive: true });
  put(box, 'file/a', 'here');
  put(box, 'folder', 'here');
  drive.write('thebird/box/file', 'there');
  drive.write('thebird/box/folder/a', 'there');
  drive.offline = false;
  await until(() => Object.keys(box.remote()).length === 4, box.describe);
  await box.same();
  assert.deepEqual(Object.entries(await box.local()).map(([path, content]) => `${path.replace(/ \(.*\)/, ' (note)')} ${content}`).sort(), ['file (note)/a here', 'file there', 'folder (note) here', 'folder/a there']);
});

test('a folder deleted while the deletion of a file in it is on its way ends without an error', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  for (const path of ['x/a', 'x/b', 'other']) put(box, path, path);
  await box.same();
  const { id } = drive.find('thebird/box/x/a');
  let held = false;
  drive.intercept = async (url, how) => {
    if (held || how.method !== 'PATCH' || !url.pathname.endsWith(id)) return undefined;
    held = true;
    const reply = await drive.fetch(url, passed(how));
    await until(() => !box.store.items.has(id), box.describe);
    return reply;
  };
  rmSync(box.path('x/a'));
  await until(() => held, box.describe);
  rmSync(box.path('x'), { recursive: true });
  await until(() => !box.store.items.has(id) && !drive.find('thebird/box/x'), box.describe);
  await box.same();
  assert.deepEqual(box.logged, []);
});

test('names and paths that no disk takes arrive under others or are told, and hold nothing else up', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const long = '\u65e5'.repeat(84);
  put(box, `${long}.x`, 'first');
  put(box, 'b', 'b');
  await box.same();
  drive.offline = true;
  await until(() => box.engine.state.online === false, box.describe);
  put(box, `${long}.x`, 'mine');
  drive.write(`thebird/box/${long}.x`, 'theirs');
  drive.rename('thebird/box/b', `${long}${long}.txt`);
  drive.write('thebird/box/..', 'dots');
  drive.write(`thebird/box/${Array.from({ length: 20 }, () => long).join('/')}/deep`, 'deep');
  put(box, 'c', 'c');
  drive.offline = false;
  await until(async () => Object.values(await box.local()).sort().join() === 'b,c,dots,mine,theirs' && box.remote().c === 'c', box.describe);
  assert.match(box.engine.problems()[0].message, /name too long/);
});

test('a commit made while the history of another machine is unpacked stays', async (t) => {
  const drive = createFakeDrive();
  const one = await openSandbox(t, drive);
  mkdirSync(one.path('p'));
  git(one.path('p'), 'init', '-q', '-b', 'main');
  git(one.path('p'), 'commit', '-q', '--allow-empty', '-m', 'first');
  await until(() => drive.find('thebird/box/p/.git/state.tgz'), one.describe);
  const two = await openSandbox(t, drive);
  await until(() => existsSync(two.path('p/.git/HEAD')) && two.engine.state.planned && two.engine.busy.size + two.engine.state.coming === 0, two.describe);
  writeFileSync(join(one.home, 'blob'), randomBytes(40e6));
  git(one.path('p'), 'hash-object', '-w', join(one.home, 'blob'));
  git(one.path('p'), 'commit', '-q', '--allow-empty', '-m', 'from one');
  await until(() => readdirSync(two.path('.thebird-drive')).some((name) => name.endsWith('.git')), two.describe, 30_000);
  git(two.path('p'), 'commit', '-q', '--allow-empty', '-m', 'from two');
  await until(() => ['first', 'from one', 'from two'].every((subject) => git(two.path('p'), 'log', '--all', '--format=%s').split('\n').includes(subject)), two.describe, 30_000);
});

test('another sandbox opened while a file is on its way gets the file, and nothing disappears here', async (t) => {
  const drive = createFakeDrive({ latency: 150 });
  const other = drive.folder('thebird/other');
  const box = await openSandbox(t, drive);
  writeFileSync(box.path('a.txt'), 'only copy');
  await until(() => [...box.engine.busy.values()].some(({ what }) => what === 'upload'), box.describe);
  await box.engine.close();
  await box.engine.open(other);
  await until(() => drive.tree('thebird/other')['a.txt'] === 'only copy', box.describe);
  assert.deepEqual(await box.local(), { 'a.txt': 'only copy' });
});

test('a folder moved into one that the list of changes shows late keeps what is only here', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  put(box, 'p/node_modules/x', 'x');
  put(box, 'p/a', 'a');
  await until(() => drive.find('thebird/box/p/a') && box.engine.busy.size === 0, box.describe);
  await wait(300);
  const late = drive.folder('thebird/box/late');
  let held = 0;
  const hide = drive.intercept = async (url, how) => {
    if (!url.pathname.endsWith('/changes')) return undefined;
    drive.intercept = null;
    const news = await (await drive.fetch(url, passed(how))).json();
    drive.intercept = hide;
    held += 1;
    return Response.json({ ...news, changes: news.changes.filter(({ fileId }) => fileId !== late) });
  };
  drive.move('thebird/box/p', 'thebird/box/late');
  await until(() => held > 3 && existsSync(box.path('late/p/a')), box.describe);
  assert.equal(readFileSync(box.path('late/p/node_modules/x'), 'utf8'), 'x');
});

test('a busy sign-in server is not a sign-out, and a problem ends with its file', async (t) => {
  const drive = createFakeDrive({ tokenSeconds: 301 });
  const box = await openSandbox(t, drive);
  let refused = 0;
  drive.intercept = (url, { method }) => {
    if (url.pathname === '/token' && refused < 3) return Response.json({ error: 'rate_limit_exceeded' }, { status: 429 + 74 * (refused++ % 2) });
    if (method === 'POST' && url.pathname.startsWith('/upload/')) return Response.json({ error: { message: 'never', errors: [{ reason: 'no' }] } }, { status: 400 });
    return undefined;
  };
  writeFileSync(box.path('a'), 'a');
  await until(() => refused === 3 && box.engine.problems().length === 1, box.describe);
  assert.equal(box.engine.state.blocked, null);
  rmSync(box.path('a'));
  await until(() => box.engine.problems().length === 0 && box.engine.state.online, box.describe);
});

test('two machines that save the settings of their programs keep both', async (t) => {
  const drive = createFakeDrive();
  const boxes = [await openSandbox(t, drive), await openSandbox(t, drive)];
  const [one, two] = boxes.map(({ store, google }, at) => {
    const folder = mkdtempSync(join(tmpdir(), 'thebird-drive-'));
    t.after(() => rmSync(folder, { recursive: true }));
    writeFileSync(join(folder, `history ${at}`), 'old');
    return { say: (text) => writeFileSync(join(folder, `history ${at}`), text), ...createHome({ folder, work: join(folder, '.cache'), google, settings: store.settings, top: () => store.settings.get('root').id }) };
  });
  const saved = () => [...drive.files.values()].filter(({ mimeType }) => mimeType === 'application/x-thebird-home');
  await one.save();
  const [{ id }] = saved();
  await two.restore({ id, md5: (await boxes[1].google.get(id)).md5Checksum });
  one.say('new commands');
  await one.save();
  two.say('new commands too');
  await two.save();
  await one.save();
  assert.deepEqual(saved().map(({ bytes }) => execFileSync('tar', ['-xzOf', '-', './history 0'], { input: bytes }).toString()).sort(), ['new commands', 'old']);
});

test('a folder deleted here comes back only when a file that somebody had just put into it shows up late', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive, { secondLookMs: 300 });
  for (const path of ['x/deep/old', 'y/known', 'other']) put(box, path, path);
  await box.same();
  const { id } = drive.find('thebird/box/y/known');
  rmSync(box.path('y'), { recursive: true });
  await until(() => !drive.find('thebird/box/y'), box.describe);
  await wait(400);
  drive.restore(id);
  await wait(400);
  assert.equal(existsSync(box.path('y')) || Boolean(drive.find('thebird/box/y')), false);
  const hidden = [];
  hiding(drive, hidden);
  hidden.push(drive.write('thebird/box/x/deep/new', 'new').id);
  rmSync(box.path('x'), { recursive: true });
  await until(() => !drive.find('thebird/box/x'), box.describe);
  drive.intercept = null;
  await until(() => existsSync(box.path('x/deep/new')), box.describe);
  await box.same();
});

test('a folder deleted here comes back when a change to a file in it, or a file moved into it, shows up late', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  for (const path of ['x/deep/known', 'y/known', 'moved', 'other']) put(box, path, path);
  await box.same();
  for (const [folder, change] of [['x', () => drive.write('thebird/box/x/deep/known', 'changed')], ['y', () => drive.move('thebird/box/moved', 'thebird/box/y')]]) {
    hiding(drive, [change().id]);
    rmSync(box.path(folder), { recursive: true });
    await until(() => !drive.find(`thebird/box/${folder}`), box.describe);
    drive.intercept = null;
    await until(() => existsSync(box.path(folder)), box.describe);
    await box.same();
  }
  assert.equal(readFileSync(box.path('x/deep/known'), 'utf8'), 'changed');
  assert.equal(readFileSync(box.path('y/moved'), 'utf8'), 'moved');
});

test('a folder deleted here stays deleted although the answer about a file saved in it comes late', async (t) => {
  const drive = createFakeDrive();
  let armed = false;
  let release = null;
  const fetch = async (url, how) => {
    if (!armed || !url.includes('/upload/')) return drive.fetch(url, how);
    armed = false;
    const answer = await drive.fetch(url, how);
    await new Promise((resolve) => (release = resolve));
    return answer;
  };
  const box = await openSandbox(t, drive, { fetch });
  for (const path of ['x/known', 'other']) put(box, path, path);
  await box.same();
  hiding(drive, [drive.find('thebird/box/x/known').id]);
  armed = true;
  put(box, 'x/known', 'changed');
  await until(() => release, box.describe);
  rmSync(box.path('x'), { recursive: true });
  await until(() => !drive.find('thebird/box/x'), box.describe).finally(() => (drive.intercept = null));
  await wait(800);
  release();
  await wait(800);
  assert.deepEqual([existsSync(box.path('x')), Boolean(drive.find('thebird/box/x'))], [false, false]);
});

test('a version overwritten unseen is kept, also when a later one is known before the upload is answered', async (t) => {
  const drive = createFakeDrive();
  let armed = false;
  const fetch = async (url, how) => {
    if (!armed || !url.includes('/upload/')) return drive.fetch(url, how);
    armed = false;
    drive.write('thebird/box/x.txt', 'theirs');
    const answer = await drive.fetch(url, how);
    drive.write('thebird/box/x.txt', 'later');
    await wait(600);
    return answer;
  };
  const box = await openSandbox(t, drive, { fetch });
  put(box, 'x.txt', 'first');
  await box.same();
  armed = true;
  put(box, 'x.txt', 'mine');
  await until(() => Object.values(box.remote()).includes('theirs'), box.describe);
  await box.same();
  assert.equal(box.remote()['x.txt'], 'later');
});

test('what is saved here while a download is put into place is kept', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  put(box, 'x.txt', 'first');
  await box.same();
  const { values } = box.store.items;
  let saved = false;
  box.store.items.values = () => {
    if (!saved && /\bat install /.test(new Error().stack)) {
      saved = true;
      put(box, 'x.txt', 'saved here');
    }
    return values();
  };
  drive.write('thebird/box/x.txt', 'from Drive');
  await until(() => saved, box.describe);
  await box.same();
  assert.ok(Object.values(box.remote()).includes('saved here'), JSON.stringify(box.remote()));
});

test('what was deleted here stays deleted when the list from Google Drive is behind', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  mkdirSync(box.path('folder'));
  put(box, 'gone.txt', 'gone');
  put(box, 'kept.txt', 'kept');
  put(box, 'purged.txt', 'purged');
  await until(() => ['folder', 'gone.txt', 'kept.txt', 'purged.txt'].every((path) => drive.find(`thebird/box/${path}`)), box.describe);
  await box.same();
  drive.listLag = () => 60_000;
  rmSync(box.path('folder'), { recursive: true });
  rmSync(box.path('gone.txt'));
  const purged = drive.find('thebird/box/purged.txt').id;
  drive.destroy('thebird/box/purged.txt');
  await until(() => !drive.find('thebird/box/folder') && !drive.find('thebird/box/gone.txt') && drive.find('thebird/box/purged.txt') && drive.find('thebird/box/purged.txt').id !== purged && box.engine.state.settling === false, box.describe);
  await wait(500);
  let asked = false;
  let listed = false;
  drive.intercept = (url) => {
    listed ||= asked && url.pathname === '/drive/v3/files' && !url.searchParams.has('q');
    if (asked || !url.pathname.endsWith('/drive/v3/changes')) return undefined;
    asked = true;
    return Response.json({ error: { errors: [{ reason: 'invalid' }] } }, { status: 400 });
  };
  await until(() => listed, box.describe);
  await wait(1000);
  assert.deepEqual(readdirSync(box.root).filter((name) => name !== '.thebird-drive').sort(), ['kept.txt', 'purged.txt']);
});

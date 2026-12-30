import assert from 'node:assert/strict';
import { appendFile, chmod, mkdir, rename, rm, stat, symlink, unlink, utimes, writeFile } from './support/drive-disk.mjs';
import { test } from 'node:test';
import { openSandbox, until, wait } from './support/drive-sandbox.mjs';
import { createFakeDrive } from './support/fake-drive.mjs';

test('a saved file reaches Google Drive and a change on Google Drive reaches the file', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await mkdir(box.path('notes/deep'), { recursive: true });
  await writeFile(box.path('notes/deep/a.txt'), 'one');
  await writeFile(box.path('run.sh'), 'echo hi');
  await chmod(box.path('run.sh'), 0o755);
  await symlink('run.sh', box.path('link'));
  await until(() => Object.keys(box.remote()).length === 3, box.describe);
  assert.deepEqual(box.remote(), { 'notes/deep/a.txt': 'one', 'run.sh': 'echo hi', link: 'run.sh' });
  drive.write('thebird/box/notes/deep/a.txt', 'two');
  drive.write('thebird/box/new folder/b.txt', 'from Drive');
  await box.same();
  const there = await box.local();
  assert.equal(there['notes/deep/a.txt'], 'two');
  assert.equal(there['new folder/b.txt'], 'from Drive');
  await writeFile(box.path('notes/deep/a.txt'), 'three');
  await until(() => box.remote()['notes/deep/a.txt'] === 'three', box.describe);
  await unlink(box.path('notes/deep/a.txt'));
  drive.trash('thebird/box/run.sh');
  await box.same();
  assert.deepEqual(Object.keys(await box.local()).sort(), ['link', 'new folder/b.txt']);
});

test('a second machine receives everything, with the same times, programs and links', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await writeFile(box.path('run.sh'), 'echo hi', { mode: 0o755 });
  await symlink('run.sh', box.path('link'));
  await until(() => Object.keys(box.remote()).length === 2, box.describe);
  const { mtimeMs } = await stat(box.path('run.sh'));
  await box.stop();
  const other = await openSandbox(t, drive);
  await other.same();
  assert.deepEqual(await other.local(), { 'run.sh': 'echo hi', link: 'run.sh' });
  const copy = await stat(other.path('run.sh'));
  assert.equal(Math.floor(copy.mtimeMs), Math.floor(mtimeMs));
  assert.equal(copy.mode & 0o777, 0o755);
});

test('renaming a folder is one request in both directions', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await mkdir(box.path('photos/2026'), { recursive: true });
  for (let i = 0; i < 30; i += 1) await writeFile(box.path(`photos/2026/${i}.txt`), `picture ${i}`);
  await until(() => Object.keys(box.remote()).length === 30, box.describe);
  await box.same();
  let before = drive.requests.length;
  await rename(box.path('photos'), box.path('pictures'));
  await until(() => drive.find('thebird/box/pictures/2026/7.txt'), box.describe);
  await box.same();
  assert.equal(drive.requests.slice(before).filter(({ method }) => method !== 'GET').length, 1);
  before = drive.requests.length;
  drive.rename('thebird/box/pictures', 'album');
  await until(async () => (await box.local())['album/2026/7.txt'], box.describe);
  await box.same();
  assert.equal(drive.requests.slice(before).filter(({ url }) => !url.includes('/changes')).length, 0);
});

test('folders that trade places on Google Drive, one of them moving into the other, arrive', async (t) => {
  const drive = createFakeDrive();
  for (const [path, content] of [['x/z/f', 'one'], ['y/g', 'two'], ['p/1', '1'], ['q/2', '2'], ['r/3', '3'], ['s/4', '4']]) drive.write(`thebird/box/${path}`, content);
  const box = await openSandbox(t, drive);
  await box.same();
  const meanwhile = async (change) => {
    drive.offline = true;
    await wait(300);
    change();
    drive.offline = false;
    await box.same();
  };
  await meanwhile(() => {
    drive.move('thebird/box/y', 'thebird/box/x/z');
    drive.rename('thebird/box/x/z/y', 'deep');
    drive.move('thebird/box/x/z', 'thebird/box');
    drive.rename('thebird/box/z', 'y');
  });
  await meanwhile(() => {
    drive.move('thebird/box/p', 'thebird/box/s');
    drive.rename('thebird/box/r', 'p');
    drive.move('thebird/box/q', 'thebird/box/p');
    drive.rename('thebird/box/s', 'q');
  });
});

test('a file changed on both sides is kept twice, under a clear name', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await writeFile(box.path('plan.md'), 'first');
  await box.same();
  await until(() => box.remote()['plan.md'], box.describe);
  drive.offline = true;
  await writeFile(box.path('plan.md'), 'mine');
  await until(() => box.engine.state.online === false, box.describe);
  drive.write('thebird/box/plan.md', 'theirs');
  drive.offline = false;
  await until(async () => Object.keys(await box.local()).length === 2, box.describe);
  await box.same();
  const here = await box.local();
  assert.equal(here['plan.md'], 'theirs');
  const [copy] = Object.keys(here).filter((name) => name !== 'plan.md');
  assert.match(copy, /^plan \(from this sandbox, \d{4}-\d\d-\d\d \d\d\.\d\d\)\.md$/);
  assert.equal(here[copy], 'mine');
  assert.equal(box.engine.conflicts().length, 1);
});

test('a file deleted on one side and changed on the other stays', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await writeFile(box.path('a.txt'), 'a');
  await writeFile(box.path('b.txt'), 'b');
  await until(() => Object.keys(box.remote()).length === 2, box.describe);
  await box.same();
  drive.offline = true;
  await until(() => box.engine.state.online === false, box.describe);
  await unlink(box.path('a.txt'));
  await writeFile(box.path('b.txt'), 'b changed here');
  drive.write('thebird/box/a.txt', 'a changed there');
  drive.trash('thebird/box/b.txt');
  await wait(500);
  drive.offline = false;
  await until(async () => Object.keys(await box.local()).length === 2, box.describe);
  await box.same();
  assert.deepEqual(await box.local(), { 'a.txt': 'a changed there', 'b.txt': 'b changed here' });
});

test('a folder deleted on Google Drive goes, but not what was written into it since', async (t) => {
  const drive = createFakeDrive();
  drive.quietFolders = true;
  const box = await openSandbox(t, drive);
  await mkdir(box.path('old/deep'), { recursive: true });
  await mkdir(box.path('mixed'), { recursive: true });
  await writeFile(box.path('old/deep/a.txt'), 'a');
  await writeFile(box.path('mixed/a.txt'), 'a');
  await until(() => Object.keys(box.remote()).length === 2, box.describe);
  await box.same();
  drive.offline = true;
  await until(() => box.engine.state.online === false, box.describe);
  await writeFile(box.path('mixed/new.txt'), 'new');
  const old = drive.trash('thebird/box/old');
  drive.trash('thebird/box/mixed');
  await wait(500);
  drive.offline = false;
  await until(async () => !Object.keys(await box.local()).includes('old/deep/a.txt'), box.describe);
  await box.same();
  assert.equal((await box.local())['mixed/new.txt'], 'new');
  drive.restore(old);
  await until(async () => (await box.local())['old/deep/a.txt'] === 'a', box.describe);
});

test('names with colons, Unicode, quotes and case differences survive', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const names = ['12:30 notes.txt', 'Zo\u00eb \u2013 \u65e5\u672c\u8a9e \ud83d\ude00.txt', "it's \"quoted\" \\ back.txt", 'readme', 'README', 'line\nbreak', '-rf', ' lead and trail '];
  for (const name of names) await writeFile(box.path(name), name);
  await until(() => Object.keys(box.remote()).length === names.length, box.describe);
  await box.same();
  const other = await openSandbox(t, drive, {});
  await other.same();
  assert.deepEqual(Object.keys(await other.local()).sort(), [...names].sort());
});

test('two files with one name on Google Drive both arrive', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  drive.write('thebird/box/twin.txt', 'first');
  const { id } = drive.write('thebird/box/other.txt', 'second');
  drive.files.get(id).name = 'twin.txt';
  await until(async () => Object.keys(await box.local()).length === 2, box.describe);
  await box.same();
  assert.deepEqual(Object.values(await box.local()).sort(), ['first', 'second']);
});

test('swapped names on Google Drive end up swapped here', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await writeFile(box.path('a'), 'A');
  await writeFile(box.path('b'), 'B');
  await until(() => Object.keys(box.remote()).length === 2, box.describe);
  await box.same();
  drive.offline = true;
  await until(() => box.engine.state.online === false, box.describe);
  const [a, b] = ['a', 'b'].map((name) => drive.find(`thebird/box/${name}`));
  drive.rename('thebird/box/a', 'c');
  drive.rename('thebird/box/b', 'a');
  drive.rename('thebird/box/c', 'b');
  assert.equal(a.name + b.name, 'ab');
  drive.offline = false;
  await until(async () => (await box.local()).a === 'B', box.describe);
  await box.same();
  assert.deepEqual(await box.local(), { a: 'B', b: 'A' });
});

test('removing the whole workspace does not empty Google Drive', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await mkdir(box.path('a'));
  await writeFile(box.path('a/one'), '1');
  await writeFile(box.path('two'), '2');
  await until(() => Object.keys(box.remote()).length === 2, box.describe);
  await box.same();
  await box.stop();
  await rm(box.root, { recursive: true });
  const again = await openSandbox(t, drive, { home: box.home });
  await again.same();
  assert.deepEqual(await again.local(), { 'a/one': '1', two: '2' });
});

test('two machines that save one file in the same second both keep their version', async (t) => {
  const drive = createFakeDrive({ latency: 30 });
  const one = await openSandbox(t, drive, { pollMs: 700 });
  await writeFile(one.path('a.txt'), 'first');
  await until(() => one.remote()['a.txt'], one.describe);
  const two = await openSandbox(t, drive, { pollMs: 700 });
  await two.same();
  await Promise.all([one, two].map((box, at) => writeFile(box.path('a.txt'), `version ${at}`)));
  const both = (tree) => ['version 0', 'version 1'].every((text) => Object.values(tree).includes(text));
  await until(async () => both(one.remote()) && both(await one.local()) && both(await two.local()), () => `${one.describe()} ${two.describe()} ${JSON.stringify(one.remote())}`);
});

test('deleting the whole folder of the sandbox on Google Drive deletes nothing here, and putting it back goes on', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await mkdir(box.path('a'));
  await writeFile(box.path('a/one'), '1');
  await writeFile(box.path('two'), '2');
  await until(() => Object.keys(box.remote()).length === 2, box.describe);
  await box.same();
  const id = drive.trash('thebird/box');
  await until(() => box.engine.state.blocked === 'folder-gone', box.describe);
  await wait(500);
  assert.deepEqual(await box.local(), { 'a/one': '1', two: '2' });
  await box.stop();
  const again = await openSandbox(t, drive, { home: box.home });
  await wait(500);
  assert.equal(again.engine.state.blocked, 'folder-gone');
  assert.deepEqual(await again.local(), { 'a/one': '1', two: '2' });
  await writeFile(again.path('three'), '3');
  drive.restore(id);
  await until(() => again.remote().three === '3', again.describe);
  await again.same();
  assert.deepEqual(await again.local(), { 'a/one': '1', two: '2', three: '3' });
});

test('two machines that make the same folder at once end up with one folder and every file', async (t) => {
  const drive = createFakeDrive();
  const boxes = [await openSandbox(t, drive), await openSandbox(t, drive)];
  drive.offline = true;
  await until(() => boxes.every(({ engine }) => engine.state.online === false), boxes[0].describe);
  for (const [at, box] of boxes.entries()) {
    await mkdir(box.path('src/deep'), { recursive: true });
    await writeFile(box.path(`src/${at}.txt`), `${at}`);
    await writeFile(box.path(`src/deep/${at}.txt`), `deep ${at}`);
  }
  await wait(500);
  drive.offline = false;
  const all = { 'src/0.txt': '0', 'src/1.txt': '1', 'src/deep/0.txt': 'deep 0', 'src/deep/1.txt': 'deep 1' };
  for (const box of boxes) {
    await until(async () => Object.keys(await box.local()).length === 4, box.describe);
    await box.same();
    assert.deepEqual(await box.local(), all);
  }
  assert.equal([...drive.files.values()].filter(({ name, trashed }) => name === 'src' && !trashed).length, 1);
});

for (const place of ['x/new.txt', 'x/deep/new.txt']) {
  test(`a folder deleted here comes back with ${place}, which came into it on Google Drive in the same moment`, async (t) => {
    const drive = createFakeDrive();
    const box = await openSandbox(t, drive);
    await mkdir(box.path('x'));
    await writeFile(box.path('x/old.txt'), 'old');
    await writeFile(box.path('kept.txt'), 'kept');
    await until(() => Object.keys(box.remote()).length === 2, box.describe);
    await box.same();
    const { id } = drive.find('thebird/box/x');
    drive.intercept = (url, { method }) => {
      if (method !== 'PATCH' || !url.pathname.endsWith(id)) return;
      drive.intercept = null;
      drive.write(`thebird/box/${place}`, 'new');
      setImmediate(() => (drive.offline = true));
      setTimeout(() => (drive.offline = false), 500);
    };
    await rm(box.path('x'), { recursive: true });
    await until(async () => (await box.local())[place] === 'new', box.describe);
    await box.same();
    assert.deepEqual(await box.local(), { 'kept.txt': 'kept', [place]: 'new' });
  });
}

test('a file saved into a folder that was just deleted on Google Drive stays', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await mkdir(box.path('x'));
  await writeFile(box.path('x/old.txt'), 'old');
  await until(() => box.remote()['x/old.txt'], box.describe);
  await box.same();
  drive.intercept = (url, { method }) => {
    if (method !== 'POST' || !url.pathname.startsWith('/upload/')) return;
    drive.intercept = null;
    drive.trash('thebird/box/x');
  };
  await writeFile(box.path('x/new.txt'), 'new');
  await until(() => box.remote()['x/new.txt'] === 'new', box.describe);
  await until(async () => !(await box.local())['x/old.txt'], box.describe);
  await box.same();
  assert.deepEqual(await box.local(), { 'x/new.txt': 'new' });
});

test('a file replaced by another one of the same size and time is still sent', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const at = new Date(1_700_000_000_000);
  await writeFile(box.path('a'), 'one');
  await utimes(box.path('a'), at, at);
  await until(() => box.remote().a === 'one', box.describe);
  await box.same();
  await writeFile(box.path('../b'), 'two');
  await utimes(box.path('../b'), at, at);
  await rename(box.path('../b'), box.path('a'));
  await until(() => box.remote().a === 'two', box.describe);
  await box.same();
});

test('a folder deleted here and moved on Google Drive comes back at its new place', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  for (const path of ['x/z', 'w']) await mkdir(box.path(path), { recursive: true });
  await writeFile(box.path('x/z/old'), 'old');
  await writeFile(box.path('w/kept'), 'kept');
  await until(() => Object.keys(box.remote()).length === 2, box.describe);
  await box.same();
  drive.offline = true;
  await until(() => box.engine.state.online === false, box.describe);
  await rm(box.path('x'), { recursive: true });
  drive.move('thebird/box/x/z', 'thebird/box/w');
  drive.write('thebird/box/w/z/new', 'new');
  await wait(500);
  drive.offline = false;
  await until(async () => (await box.local())['w/z/new'] === 'new', box.describe);
  await box.same();
  assert.deepEqual(await box.local(), { 'w/kept': 'kept', 'w/z/new': 'new', 'w/z/old': 'old' });
});

test('a file that is written all the time is saved too', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive, { quietMs: 1000, mostMs: 1500 });
  let lines = 0;
  const writing = setInterval(() => appendFile(box.path('log'), `${lines += 1}\n`), 100);
  t.after(() => clearInterval(writing));
  await until(() => (box.remote().log ?? '').split('\n').length > 40, box.describe);
});

test('a folder moved on Google Drive and a new one at its old place stay two folders', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await mkdir(box.path('x/z'), { recursive: true });
  await mkdir(box.path('w'));
  await writeFile(box.path('x/z/old'), 'old');
  await writeFile(box.path('w/kept'), 'kept');
  await until(() => Object.keys(box.remote()).length === 2, box.describe);
  await box.same();
  drive.offline = true;
  await until(() => box.engine.state.online === false, box.describe);
  drive.move('thebird/box/x/z', 'thebird/box/w');
  drive.write('thebird/box/x/z/new', 'new');
  drive.offline = false;
  await until(async () => Object.keys(await box.local()).length === 3, box.describe);
  await box.same();
  assert.deepEqual(await box.local(), { 'w/kept': 'kept', 'w/z/old': 'old', 'x/z/new': 'new' });
});

test('a file in a folder that was merged into a deleted one, which nobody has seen, stays', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await mkdir(box.path('x/deep'), { recursive: true });
  await writeFile(box.path('kept'), 'kept');
  await writeFile(box.path('x/deep/late'), 'late');
  await until(() => Object.keys(box.remote()).length === 2, box.describe);
  await box.same();
  drive.write('thebird/box/y/file', 'file');
  drive.find('thebird/box/x').appProperties = { merged: drive.find('thebird/box/y').id };
  drive.trash('thebird/box/y');
  drive.trash('thebird/box/x');
  await until(() => box.remote()['x/deep/late'], box.describe);
  await box.same();
  assert.deepEqual(await box.local(), { kept: 'kept', 'x/deep/late': 'late' });
});

test('a file in a folder that was merged into one that is already gone arrives', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  for (const name of ['x', 'y', 'z']) {
    await mkdir(box.path(name));
    await writeFile(box.path(`${name}/${name}`), name);
  }
  await until(() => ['x/x', 'y/y', 'z/z'].every((path) => box.remote()[path]), box.describe);
  await box.same();
  const [x, y, z] = ['x', 'y', 'z'].map((name) => drive.find(`thebird/box/${name}`));
  y.appProperties = { merged: z.id };
  drive.trash('thebird/box/y');
  await until(() => box.store.buried.has(y.id) && box.remote()['z/y'] === 'y', box.describe);
  await box.same();
  x.appProperties = { merged: y.id };
  drive.trash('thebird/box/x');
  await until(() => box.remote()['z/x'] === 'x', box.describe);
  await box.same();
  assert.deepEqual(await box.local(), { 'z/x': 'x', 'z/y': 'y', 'z/z': 'z' });
});

for (const deleted of [false, true]) {
  test(`files in folders that were merged one into the next arrive${deleted ? ' although the last one was deleted' : ''}`, async (t) => {
    const drive = createFakeDrive();
    const box = await openSandbox(t, drive);
    for (const name of ['x', 'y', 'z']) {
      await mkdir(box.path(name));
      await writeFile(box.path(`${name}/${name}`), name);
    }
    await until(() => ['x/x', 'y/y', 'z/z'].every((path) => box.remote()[path]), box.describe);
    await box.same();
    const [x, y, z] = ['x', 'y', 'z'].map((name) => drive.find(`thebird/box/${name}`));
    x.appProperties = { merged: y.id };
    y.appProperties = { merged: z.id };
    drive.trash('thebird/box/x');
    drive.trash('thebird/box/y');
    if (deleted) drive.trash('thebird/box/z');
    const all = deleted ? { 'x/x': 'x', 'y/y': 'y' } : { 'z/x': 'x', 'z/y': 'y', 'z/z': 'z' };
    await until(async () => Object.entries(all).every(([path, content]) => box.remote()[path] === content), box.describe);
    await box.same();
    assert.deepEqual(await box.local(), all);
    assert.deepEqual(box.engine.problems(), []);
  });
}

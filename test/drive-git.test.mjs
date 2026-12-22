import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { openSandbox, until, wait } from './support/drive-sandbox.mjs';
import { createFakeDrive } from './support/fake-drive.mjs';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' } });
const state = (drive) => drive.find('thebird/box/project/.git/state.tgz');

test('a repository comes back on another machine with its whole history, stashes and branches', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const project = box.path('project');
  await mkdir(project);
  git(project, 'init', '-q', '-b', 'main');
  await writeFile(`${project}/a.txt`, 'one');
  await writeFile(`${project}/.gitignore`, 'build/\n*.log\n.env\n');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'first');
  git(project, 'switch', '-qc', 'feature');
  await writeFile(`${project}/a.txt`, 'two');
  git(project, 'commit', '-qam', 'second');
  git(project, 'gc', '-q');
  await writeFile(`${project}/a.txt`, 'stashed');
  git(project, 'stash', '-q');
  await mkdir(`${project}/build`);
  await mkdir(`${project}/node_modules/x`, { recursive: true });
  for (const path of ['build/out.js', 'node_modules/x/index.js', 'debug.log', '.env', 'notes.txt']) await writeFile(`${project}/${path}`, path);
  await until(() => state(drive) && drive.find('thebird/box/project/notes.txt') && drive.find('thebird/box/project/.env') && box.engine.busy.size === 0 && box.engine.state.waiting === 0, box.describe);
  await wait(500);
  const saved = Object.keys(box.remote());
  assert.ok(!saved.some((path) => /build|node_modules|debug\.log/.test(path)), saved.join('\n'));
  assert.ok(saved.length < 12, saved.join('\n'));
  const { version } = state(drive);
  await writeFile(`${project}/a.txt`, 'three');
  git(project, 'status');
  await until(() => box.remote()['project/a.txt'] === 'three', box.describe);
  assert.equal(state(drive).version, version);
  const log = git(project, 'log', '--all', '--format=%H %s');
  await box.stop();

  const other = await openSandbox(t, drive);
  const copy = other.path('project');
  await until(() => existsSync(`${copy}/.git/HEAD`) && existsSync(`${copy}/a.txt`) && other.engine.busy.size === 0 && other.engine.state.coming === 0, other.describe);
  assert.equal(git(copy, 'log', '--all', '--format=%H %s'), log);
  assert.equal(git(copy, 'branch', '--show-current').trim(), 'feature');
  git(copy, 'fsck', '--strict');
  assert.equal(await readFile(`${copy}/a.txt`, 'utf8'), 'three');
  assert.match(git(copy, 'stash', 'list'), /stash@\{0\}/);
  git(copy, 'commit', '-qam', 'third');
  await until(() => state(drive).version !== version && other.engine.busy.size === 0 && other.engine.state.waiting === 0, other.describe);
  assert.deepEqual(other.logged, []);

  const again = await openSandbox(t, drive, { home: box.home });
  await until(() => git(project, 'log', '--format=%s', '-1').trim() === 'third', again.describe);
  git(project, 'fsck', '--strict');
  assert.equal(git(project, 'status', '--porcelain').trim().split('\n').filter((line) => !line.startsWith('??')).join(), '');
});

test('commits made on two machines at once are all kept, the others as branches of their own', async (t) => {
  const drive = createFakeDrive();
  const one = await openSandbox(t, drive);
  await mkdir(one.path('project'));
  git(one.path('project'), 'init', '-q', '-b', 'main');
  git(one.path('project'), 'commit', '-q', '--allow-empty', '-m', 'first');
  await until(() => state(drive), one.describe);
  const two = await openSandbox(t, drive);
  await until(() => existsSync(two.path('project/.git/HEAD')), two.describe);
  drive.offline = true;
  for (const [box, name] of [[one, 'mine'], [two, 'theirs']]) git(box.path('project'), 'commit', '-q', '--allow-empty', '-m', name);
  await wait(600);
  drive.offline = false;
  const subjects = (box) => git(box.path('project'), 'log', '--all', '--format=%s').trim().split('\n').sort().join();
  await until(() => subjects(one) === 'first,mine,theirs' && subjects(two) === 'first,mine,theirs', () => `${one.describe()}\n${two.describe()}\n${subjects(one)} | ${subjects(two)}`);
  for (const box of [one, two]) git(box.path('project'), 'fsck', '--strict');
  assert.match(git(one.path('project'), 'branch', '-a'), /remotes\/drive-\d{4}-\d\d-\d\d-\d\d\.\d\d\/main/);
});

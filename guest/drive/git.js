import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { problem } from './google.js';
import { gitTag } from './tree.js';

const run = promisify(execFile);
const LEFT_OUT = ['./objects/pack', '*.lock', './fsmonitor--daemon*'].map((name) => `--exclude=${name}`);

export const packGit = async (folder, file) => {
  await run('tar', ['-czf', file, '--sort=name', ...LEFT_OUT, '-C', folder, '.']).catch(({ code, stderr }) => {
    throw problem(code === 1 ? 'changed' : 'refused', `its history could not be packed: ${stderr.trim().split('\n')[0]}`);
  });
};

const opened = async (file, folder) => {
  const made = `${file}.git`;
  rmSync(made, { recursive: true, force: true });
  mkdirSync(join(made, 'objects'), { recursive: true });
  mkdirSync(join(folder, 'objects'), { recursive: true });
  await run('tar', ['-xzf', file, '-C', made]);
  await run('cp', ['-a', '--update=none', `${made}/objects/.`, join(folder, 'objects')]);
  return made;
};

const swap = (folder, made, old) => {
  for (const name of new Set([folder, made].flatMap((at) => readdirSync(at)))) {
    if (name === 'objects') continue;
    if (existsSync(join(folder, name))) renameSync(join(folder, name), join(old, name));
    if (existsSync(join(made, name))) renameSync(join(made, name), join(folder, name));
  }
};

export const unpackGit = async (file, folder, tag) => {
  const made = await opened(file, folder);
  const tagOf = (at) => (existsSync(join(at, 'HEAD')) ? gitTag(at) : null);
  const [old, back] = ['old', 'back'].map((name) => join(made, 'objects', name));
  [old, back].forEach((at) => mkdirSync(at));
  const steady = !existsSync(join(folder, 'index.lock')) && tagOf(folder) === tag;
  if (steady) swap(folder, made, old);
  const whole = steady && tagOf(old) === tag;
  if (steady && !whole) swap(folder, old, back);
  rmSync(made, { recursive: true });
  if (!whole) throw problem('changed', 'it changed here while it was fetched');
};

const refsOf = async (folder) => {
  const ask = async (...args) => (await run('git', ['--git-dir', folder, ...args])).stdout.split('\n').filter(Boolean);
  const stashes = await ask('reflog', 'show', '--format=%H', 'refs/stash', '--').catch(() => []);
  const alone = await ask('symbolic-ref', '-q', 'HEAD').then(() => [], () => ask('rev-parse', '--verify', 'HEAD').catch(() => []));
  return [...await ask('for-each-ref', '--format=%(objectname) %(refname:lstrip=2)', 'refs/heads'), ...(await ask('for-each-ref', '--format=%(objectname) %(refname:lstrip=1)', 'refs/tags')), ...stashes.map((id, at) => `${id} stash-${at + 1}`), ...alone.map((id) => `${id} detached`)];
};

export const joinGit = async (file, folder, remote) => {
  const made = await opened(file, folder);
  const [theirs, ours] = await Promise.all([made, folder].map(refsOf));
  const known = new Set(ours.map((line) => line.replace(/ stash-\d+$/, ' stash')));
  for (const line of theirs.filter((one) => !known.has(one.replace(/ stash-\d+$/, ' stash')))) {
    const at = line.indexOf(' ');
    await run('git', ['--git-dir', folder, 'update-ref', `refs/remotes/${remote}/${line.slice(at + 1)}`, line.slice(0, at)]).catch(({ stderr }) => {
      throw problem('changed', `its other half has not arrived yet: ${stderr.trim()}`);
    });
  }
  rmSync(made, { recursive: true });
};

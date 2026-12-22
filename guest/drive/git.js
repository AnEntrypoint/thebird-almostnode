import { execFile } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { problem } from './google.js';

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

export const unpackGit = async (file, folder) => {
  const made = await opened(file, folder);
  const old = join(made, 'objects', 'old');
  mkdirSync(old);
  const names = readdirSync(made).filter((name) => name !== 'objects');
  for (const name of readdirSync(folder)) if (name !== 'objects' && !names.includes(name)) rmSync(join(folder, name), { recursive: true, force: true });
  for (const name of names) {
    try {
      renameSync(join(folder, name), join(old, name));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    renameSync(join(made, name), join(folder, name));
  }
  rmSync(made, { recursive: true });
};

export const joinGit = async (file, folder, remote) => {
  const made = await opened(file, folder);
  const [theirs, ours] = await Promise.all([made, folder].map(async (at) => (await run('git', ['--git-dir', at, 'for-each-ref', '--format=%(objectname) %(refname:lstrip=2)', 'refs/heads'])).stdout.split('\n')));
  for (const line of theirs.filter((one) => one && !ours.includes(one))) {
    const at = line.indexOf(' ');
    await run('git', ['--git-dir', folder, 'update-ref', `refs/remotes/${remote}/${line.slice(at + 1)}`, line.slice(0, at)]).catch(({ stderr }) => {
      throw problem('changed', `its other half has not arrived yet: ${stderr.trim()}`);
    });
  }
  rmSync(made, { recursive: true });
};

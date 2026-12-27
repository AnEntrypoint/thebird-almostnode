import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { digest, download } from './unkernel.js';

const root = join(import.meta.dirname, '..');

export const FILES = ['opencode.patch.zst', 'tui.json'];

export const tuiVersion = () => JSON.parse(readFileSync(join(root, 'desktop', 'opencode', 'package.json'))).dependencies['@opencode/sdk'];

export const tuiKey = () => digest(tuiVersion(), join(root, 'scripts', 'opencode-tui'));

export const tuiDir = () => join(root, '.thebird', 'opencode-tui', tuiKey());

export const tuiBuild = async () => {
  if (FILES.every((name) => existsSync(join(tuiDir(), name)))) return tuiDir();
  const tag = `opencode-tui-${tuiKey()}`;
  const sums = join(tuiDir(), 'SHA256SUMS');
  if (!await download(tag, 'SHA256SUMS', sums)) return null;
  for (const name of FILES) {
    const unchecked = join(tuiDir(), `${name}.unchecked`);
    if (!await download(tag, name, unchecked)) return null;
    const sum = createHash('sha256').update(readFileSync(unchecked)).digest('hex');
    if (!readFileSync(sums, 'utf8').split('\n').includes(`${sum}  ${name}`)) throw new Error(`${name} of ${tag} does not match its checksum`);
    renameSync(unchecked, join(tuiDir(), name));
  }
  return tuiDir();
};

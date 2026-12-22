import { watch } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const SETTLE_MS = 100;
const MAX_FILES = 50;

export const watchFiles = (root, watched, tell) => {
  const folders = new Map();
  const touched = new Set();
  let timer = null;

  const drop = (path) => {
    folders.get(path)?.close();
    folders.delete(path);
  };

  const add = async (folder, known) => {
    if (folders.has(folder) || !watched(folder)) return;
    try {
      const watcher = watch(folder, (_, name) => touch(join(folder, name ?? '')));
      watcher.on('error', () => drop(folder));
      folders.set(folder, watcher);
      for (const entry of await readdir(folder, { withFileTypes: true })) {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) await add(path, known);
        else if (!known) touch(path);
      }
    } catch (error) {
      drop(folder);
      if (error.code !== 'ENOENT') console.error(`changes in ${folder} are not reported: ${error.message}`);
    }
  };

  const report = async () => {
    timer = null;
    const paths = [...touched];
    touched.clear();
    const changes = [];
    for (const path of paths) {
      const info = await stat(path).catch(() => null);
      if (info?.isDirectory()) await add(path, false);
      else if (info) changes.push({ type: 'write', path });
      else if (folders.has(path)) drop(path);
      else changes.push({ type: 'remove', path });
    }
    if (changes.length) tell(changes.slice(0, MAX_FILES));
  };

  const touch = (path) => {
    if (!watched(path)) return;
    touched.add(path);
    timer ??= setTimeout(report, SETTLE_MS);
  };

  return add(root, true);
};

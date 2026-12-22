import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, watch } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SETTLE_MS = 300;
const RESCAN_MS = 600_000;
const GENERATED = /\.(o|obj|a|la|lo|so|d|pyc|pyo|class|log|tmp|swp|gch|pch|map)$|~$/;
const TEMPORARY = /^(\.~lock\..*#|\..*\.sw[a-p]|\.#.*|4913)$/;
const PACK = /^pack-.*\.(pack|idx|rev|bitmap|mtimes)$/;

export const WORK = '.thebird-drive';
export const REPRODUCIBLE = new Set(['node_modules', 'bower_components', '__pycache__', '.cache', '.venv', '.tox', '.gradle', '.next', '.nuxt', '.output', '.turbo', '.parcel-cache', '.svelte-kit', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.terraform']);
export const ARCHIVE = process.env.THEBIRD_ARCHIVE ?? '/mnt/archive';
export const GIT_STATE = 'state.tgz';
export const parentOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
export const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);
export const within = (path, folder) => path.startsWith(`${folder}/`);
export const joined = (folder, name) => (folder ? `${folder}/${name}` : name);

const archivedAs = (target) => (target.startsWith(`${ARCHIVE}/`) ? target.slice(ARCHIVE.length + 1).split('/')[0] : null);
export const archiveLink = ({ id, size, mtime, exec }, path) => `${ARCHIVE}/${id}/${size}-${mtime}${exec ? '-x' : ''}/${nameOf(path)}`;

export const look = (file) => {
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (!info) return null;
  const { ino, size, blocks, mode } = info;
  const mtime = Math.floor(info.mtimeMs);
  const facts = { ino, size, mtime, used: Math.max(info.atimeMs, info.mtimeMs), blocks };
  if (info.isDirectory()) return { ...facts, kind: 'folder', tag: 'folder' };
  if (info.isSymbolicLink()) {
    const target = readlinkSync(file);
    const id = archivedAs(target);
    return { ...facts, kind: id ? 'archived' : 'link', target, id, tag: `link ${target}` };
  }
  if (!info.isFile()) return null;
  const exec = (mode & 0o100) !== 0;
  return { ...facts, kind: 'file', exec, tag: `${size} ${info.mtimeMs}${exec ? ' x' : ''}` };
};

const isGit = (names) => names.has('HEAD') && names.has('objects') && names.has('refs');

export const gitTag = (folder) => {
  const hash = createHash('sha1');
  const add = (path) => {
    try {
      hash.update(`${path}\n`).update(readFileSync(join(folder, path)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  };
  for (const path of ['HEAD', 'packed-refs', 'config', 'logs/refs/stash']) add(path);
  for (const entry of readdirSync(join(folder, 'refs'), { recursive: true, withFileTypes: true })) if (entry.isFile() && !entry.name.endsWith('.lock')) add(join(entry.parentPath, entry.name).slice(folder.length + 1));
  return `git ${hash.digest('hex')}`;
};

export const watchTree = ({ root, changed, log }) => {
  const entries = new Map();
  const children = new Map();
  const watchers = new Map();
  const repositories = new Map();
  const left = new Map();
  const dirty = new Set();
  let timer = null;
  let scanning = Promise.resolve();
  let working = 0;
  let stopped = false;

  const full = (path) => join(root, path);
  const childrenOf = (path) => [...(children.get(path) ?? [])];
  const soon = (path) => {
    dirty.add(path);
    timer ??= setTimeout(() => queue(rescan), SETTLE_MS);
  };

  const unlisten = (path) => {
    watchers.get(path)?.close();
    watchers.delete(path);
  };

  const listen = (path, report = path) => {
    if (watchers.has(path) || stopped) return;
    try {
      const watcher = watch(full(path), (event, name) => {
        if (name === nameOf(path)) unlisten(path);
        soon(report);
      });
      watcher.on('error', () => unlisten(path));
      watchers.set(path, watcher);
    } catch (error) {
      if (error.code !== 'ENOENT') log(`changes in ${path || root} are found only every ten minutes: ${error.message}`);
    }
  };

  const remove = (path) => {
    for (const child of childrenOf(path)) remove(child);
    children.get(parentOf(path))?.delete(path);
    for (const held of [entries, children, repositories, left]) held.delete(path);
    unlisten(path);
  };

  const put = (path, entry) => {
    const before = entries.get(path);
    if (before?.kind === 'folder' && before.ino !== entry.ino) remove(path);
    entries.set(path, { ...entry, seen: before?.tag === entry.tag && before.ino === entry.ino ? before.seen : Date.now() });
    if (!children.has(parentOf(path))) children.set(parentOf(path), new Set());
    children.get(parentOf(path)).add(path);
  };

  const repositoryOf = (path) => {
    for (let at = path; ; at = parentOf(at)) {
      if (repositories.has(at)) return at;
      if (!at) return null;
    }
  };

  const readIgnored = async (path) => {
    const { stdout } = await run('git', ['-C', full(path), 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'], { maxBuffer: 256 * 1024 ** 2 }).catch(({ message }) => {
      log(`git could not say what ${path || root} ignores: ${message}`);
      return { stdout: '' };
    });
    repositories.set(path, new Set(stdout.split('\0').filter((name) => name.endsWith('/') || GENERATED.test(name)).map((name) => joined(path, name.replace(/\/$/, '')))));
  };

  const scanGit = (path) => {
    const objects = joined(path, 'objects');
    const packs = joined(objects, 'pack');
    const refs = joined(path, 'refs');
    for (const folder of [path, objects, packs]) {
      const entry = look(full(folder));
      if (!entry) return;
      put(folder, entry);
      listen(folder, path);
    }
    listen(refs, path);
    for (const entry of readdirSync(full(refs), { recursive: true, withFileTypes: true })) if (entry.isDirectory()) listen(join(entry.parentPath, entry.name).slice(root.length + 1), path);
    put(joined(path, GIT_STATE), { kind: 'git', tag: gitTag(full(path)), ino: `git ${entries.get(path).ino}`, size: 0, mtime: Date.now(), used: Date.now(), blocks: 0, repository: true });
    const found = new Set(readdirSync(full(packs)).filter((name) => PACK.test(name)).map((name) => joined(packs, name)));
    for (const file of found) {
      const entry = look(full(file));
      if (entry) put(file, { ...entry, repository: true });
    }
    for (const known of childrenOf(packs)) if (!found.has(known)) remove(known);
  };

  const namesIn = (path) => {
    try {
      return new Set(readdirSync(full(path)));
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) throw error;
      return null;
    }
  };

  const scan = async (path, deep = false) => {
    listen(path);
    const names = namesIn(path);
    if (names === null) return;
    if (path && isGit(names)) return scanGit(path);
    const found = [...names].filter((name) => !(path === '' && name === WORK) && !TEMPORARY.test(name)).map((name) => [joined(path, name), look(full(joined(path, name)))]).filter(([, entry]) => entry);
    const news = found.some(([child, { kind, tag }]) => (kind === 'folder' || GENERATED.test(child) ? !entries.has(child) && !left.has(child) : nameOf(child) === '.gitignore' && entries.get(child)?.tag !== tag));
    const top = names.has('.git') && existsSync(full(joined(path, '.git/HEAD'))) ? path : repositoryOf(path);
    if (top !== null && (news || !repositories.has(top))) await readIgnored(top);
    const here = new Set();
    for (const [child, entry] of found) {
      const inside = entry.kind === 'folder' && !REPRODUCIBLE.has(nameOf(child)) ? namesIn(child) : new Set();
      if (inside === null || REPRODUCIBLE.has(nameOf(child)) || repositories.get(top)?.has(child) || inside.has('CACHEDIR.TAG') || inside.has('pyvenv.cfg')) {
        if (entries.has(child)) remove(child);
        left.set(child, repositories.get(top)?.has(child) && !REPRODUCIBLE.has(nameOf(child)) ? 'ignored' : 'reproducible');
        continue;
      }
      here.add(child);
      left.delete(child);
      const known = entries.get(child);
      put(child, { ...entry, repository: top !== null });
      if (entry.kind === 'folder' && (deep || known?.ino !== entry.ino)) await scan(child, deep);
    }
    for (const known of childrenOf(path)) if (!here.has(known)) remove(known);
    for (const known of [...left.keys()]) if (parentOf(known) === path && !names.has(nameOf(known))) left.delete(known);
  };

  const rescan = async () => {
    timer = null;
    const paths = [...dirty].sort();
    dirty.clear();
    for (const path of paths) if (path === '' || entries.has(path)) await scan(path);
  };

  const settled = (path) => {
    const now = look(full(path));
    if (now?.tag !== entries.get(path)?.tag) return false;
    const names = now?.kind === 'folder' ? namesIn(path) ?? new Set() : new Set();
    if (isGit(names)) return gitTag(full(path)) === entries.get(joined(path, GIT_STATE))?.tag;
    return [...names].every((name) => TEMPORARY.test(name) || left.has(joined(path, name)) || settled(joined(path, name)));
  };

  const queue = (work) => {
    working += 1;
    scanning = scanning.then(work).catch((error) => log(error.stack)).then(() => {
      working -= 1;
      if (!stopped) changed();
    });
    return scanning;
  };
  const again = setInterval(() => queue(() => scan('', true)), RESCAN_MS);

  return {
    get scanning() { return working > 0; },
    entries,
    left,
    full,
    childrenOf,
    ready: queue(() => scan('', true)),
    rescan: (...paths) => queue(async () => {
      for (const path of paths) await scan(path);
    }),
    refresh(path) {
      const entry = look(full(path));
      if (entry) put(path, { ...entry, repository: repositoryOf(path) !== null });
      else remove(path);
      if (entry?.kind === 'folder') soon(path);
      return entries.get(path);
    },
    remove,
    settled,
    stop() {
      stopped = true;
      clearInterval(again);
      clearTimeout(timer);
      for (const path of [...watchers.keys()]) unlisten(path);
    },
  };
};

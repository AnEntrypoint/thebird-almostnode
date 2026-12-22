import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, watch } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SETTLE_MS = 300;
const RESCAN_MS = 600_000;
const AGAIN_MS = 10_000;
const GENERATED = /\.(o|obj|a|la|lo|so|d|pyc|pyo|class|log|tmp|swp|gch|pch|map)$|~$/;
const TEMPORARY = /^(\.~lock\..*#|\..*\.sw[a-p]|\.#.*)$/;
const ENVIRONMENT = /^(bin|include|lib|lib64|share|etc|pyvenv\.cfg|CACHEDIR\.TAG|\.gitignore|\.lock)$/;
export const GONE = new Set(['ENOENT', 'ENOTDIR', 'ESTALE', 'EISDIR', 'EINVAL', 'EEXIST', 'ENOTEMPTY']);
const PACK = /^pack-.*\.(pack|idx|rev|bitmap|mtimes)$/;

export const WORK = '.thebird-drive';
export const REPRODUCIBLE = new Set(['node_modules', 'bower_components', '__pycache__', '.cache', '.venv', '.tox', '.gradle', '.next', '.nuxt', '.output', '.turbo', '.parcel-cache', '.svelte-kit', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.terraform']);
export const ARCHIVE = process.env.THEBIRD_ARCHIVE ?? '/mnt/archive';
export const GIT_STATE = 'state.tgz';
export const parentOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
export const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);
export const within = (path, folder) => path.startsWith(`${folder}/`);
export const joined = (folder, name) => (folder ? `${folder}/${name}` : name);

const unlessGone = (work, otherwise = null) => {
  try {
    return work();
  } catch (error) {
    if (!GONE.has(error.code)) throw error;
    return otherwise;
  }
};

const archivedAs = (target) => (target.startsWith(`${ARCHIVE}/`) ? target.slice(ARCHIVE.length + 1).split('/')[0] : null);
export const archiveLink = ({ id, size, mtime, exec }, path) => `${ARCHIVE}/${id}/${size}-${mtime}${exec ? '-x' : ''}/${nameOf(path)}`;

export const look = (file) => {
  const info = unlessGone(() => lstatSync(file));
  if (!info) return null;
  const { ino, size, blocks, mode, ctimeMs: ctime } = info;
  const mtime = Math.floor(info.mtimeMs);
  const facts = { ino, size, mode: mode & 0o777, mtime, ctime, used: Math.max(info.atimeMs, info.mtimeMs), blocks };
  if (info.isDirectory()) return { ...facts, kind: 'folder', tag: 'folder' };
  if (info.isSymbolicLink()) {
    const target = unlessGone(() => readlinkSync(file));
    if (target === null) return null;
    const id = archivedAs(target);
    return { ...facts, kind: id ? 'archived' : 'link', target, id, tag: `link ${target}` };
  }
  if (!info.isFile()) return null;
  const exec = (mode & 0o100) !== 0;
  return { ...facts, kind: 'file', exec, tag: `${size} ${info.mtimeMs}${exec ? ' x' : ''}` };
};

const isGit = (folder, names) => names.has('HEAD') && ['objects', 'refs'].every((name) => names.has(name) && look(join(folder, name))?.kind === 'folder');
const isRemade = (names) => names.has('CACHEDIR.TAG') || (names.has('pyvenv.cfg') && [...names].every((name) => ENVIRONMENT.test(name)));

const filesIn = (folder) => unlessGone(() => readdirSync(folder, { recursive: true, withFileTypes: true }), []).filter((entry) => entry.isFile() && !/\.lock$/.test(entry.name)).map((entry) => join(entry.parentPath, entry.name)).filter((file) => !/\/hooks\/[^/]*\.sample$/.test(file));
const modulesOf = (folder) => ['modules', 'worktrees'].flatMap((inner) => unlessGone(() => readdirSync(join(folder, inner), { recursive: true, withFileTypes: true }), []).filter((entry) => entry.isFile() && entry.name === 'HEAD' && !/\/(logs|refs)(\/|$)/.test(entry.parentPath.slice(folder.length))).map(({ parentPath }) => parentPath));

export const gitTag = (folder) => {
  const hash = createHash('sha1');
  const parts = [folder, ...modulesOf(folder)].flatMap((at) => [...['HEAD', 'packed-refs', 'config', 'info/exclude', 'logs/refs/stash'].map((name) => join(at, name)), ...['refs', 'hooks'].flatMap((name) => filesIn(join(at, name)))]);
  for (const file of parts.sort()) unlessGone(() => hash.update(`${file.slice(folder.length)}\n`).update(readFileSync(file)));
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
  let whole = false;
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
    for (const child of left.keys()) if (within(child, path)) left.delete(child);
    children.get(parentOf(path))?.delete(path);
    for (const held of [entries, children, repositories, left]) held.delete(path);
    unlisten(path);
  };
  const isLeft = (path) => {
    for (let at = path; at; at = parentOf(at)) if (left.has(at) || at === WORK) return true;
    return false;
  };

  const stays = (before, entry) => before?.kind === entry.kind && before.ino === entry.ino;
  const put = (path, entry) => {
    const before = entries.get(path);
    if (before?.kind === 'folder' && !stays(before, entry)) remove(path);
    entries.set(path, { ...entry, seen: before?.tag === entry.tag && before.ino === entry.ino && before.ctime === entry.ctime ? before.seen : performance.now() });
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
      if (!entry) continue;
      put(folder, entry);
      listen(folder, path);
    }
    listen(refs, path);
    for (const entry of readdirSync(full(refs), { recursive: true, withFileTypes: true })) if (entry.isDirectory()) listen(join(entry.parentPath, entry.name).slice(root.length + 1), path);
    put(joined(path, GIT_STATE), { kind: 'git', tag: gitTag(full(path)), ino: `git ${entries.get(path).ino}`, size: 0, mtime: Date.now(), used: Date.now(), blocks: 0, repository: true });
    const found = new Set([...unlessGone(() => namesIn(packs), [])].filter((name) => PACK.test(name)).map((name) => joined(packs, name)));
    for (const file of found) {
      const entry = look(full(file));
      if (entry) put(file, { ...entry, repository: true });
    }
    for (const known of childrenOf(packs)) if (!found.has(known)) remove(known);
  };

  const namesIn = (path) => new Set(readdirSync(full(path)));
  const remadeIn = (path) => {
    try {
      return isRemade(namesIn(path));
    } catch {
      return false;
    }
  };

  const reasonFor = (path, name, entry) => {
    if (path === '' && name === WORK) return 'work';
    if (TEMPORARY.test(name)) return 'temporary';
    if (entry) return null;
    return name.includes('\ufffd') ? 'its name is not valid text' : 'special';
  };

  const scanned = async (path, deep) => {
    try {
      await scan(path, deep);
    } catch (error) {
      if (GONE.has(error.code)) return soon(look(full(path)) ? path : parentOf(path));
      remove(path);
      left.set(path, `it cannot be read: ${error.message}`);
    }
  };

  const scan = async (path, deep = false) => {
    listen(path);
    const names = namesIn(path);
    if (path && isGit(full(path), names)) return scanGit(path);
    const found = [];
    for (const name of names) {
      const child = joined(path, name);
      const entry = look(full(child));
      const reason = reasonFor(path, name, entry);
      if (reason === null) found.push([child, entry]);
      else {
        if (entries.has(child)) remove(child);
        left.set(child, reason);
      }
    }
    if (!names.has('.git')) repositories.delete(path);
    const news = found.some(([child, { kind, tag }]) => (kind === 'folder' || GENERATED.test(child) ? !entries.has(child) && !left.has(child) : nameOf(child) === '.gitignore' && entries.get(child)?.tag !== tag));
    const top = names.has('.git') && existsSync(full(joined(path, '.git/HEAD'))) ? path : repositoryOf(path);
    if (top !== null && (news || !repositories.has(top))) await readIgnored(top);
    const here = new Set();
    for (const [child, entry] of found) {
      const remade = REPRODUCIBLE.has(nameOf(child)) || (entry.kind === 'folder' && remadeIn(child));
      if (remade || repositories.get(top)?.has(child)) {
        if (entries.has(child)) remove(child);
        left.set(child, remade ? 'reproducible' : 'ignored');
        continue;
      }
      here.add(child);
      const known = entries.get(child);
      left.delete(child);
      put(child, { ...entry, repository: top !== null });
      if (entry.kind === 'folder' && (deep || !stays(known, entry))) await scanned(child, deep);
    }
    for (const known of childrenOf(path)) if (!here.has(known)) remove(known);
    for (const known of [...left.keys()]) if (parentOf(known) === path && !names.has(nameOf(known))) left.delete(known);
  };

  const scanAll = async () => {
    mkdirSync(root, { recursive: true });
    await scan('', true);
    whole = true;
  };

  const rescan = async () => {
    timer = null;
    const paths = [...dirty].sort();
    dirty.clear();
    if (!whole) return scanAll();
    if (paths.includes('')) await scan('');
    for (const path of paths) if (path && entries.has(path)) await scanned(path);
  };

  const settled = (path) => {
    const now = look(full(path));
    const entry = entries.get(path);
    if (!now || !entry || now.tag !== entry.tag) return false;
    if (now.kind !== 'folder') return now.ino === entry.ino && now.ctime === entry.ctime;
    const names = namesIn(path);
    if (isGit(full(path), names)) return gitTag(full(path)) === entries.get(joined(path, GIT_STATE))?.tag;
    return [...names].every((name) => left.has(joined(path, name)) || settled(joined(path, name)));
  };

  const queue = (work) => {
    working += 1;
    scanning = scanning.then(work).catch((error) => {
      log(error.stack);
      if (!whole && !stopped) timer ??= setTimeout(() => queue(rescan), AGAIN_MS);
    }).then(() => {
      working -= 1;
      if (!stopped) changed();
    });
    return scanning;
  };
  const again = setInterval(() => queue(scanAll), RESCAN_MS);

  return {
    get scanning() { return working > 0 || !whole; },
    entries,
    left,
    isLeft,
    full,
    childrenOf,
    ready: queue(scanAll),
    rescan: (...paths) => queue(async () => {
      for (const path of paths) await (path ? scanned(path) : scan(''));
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

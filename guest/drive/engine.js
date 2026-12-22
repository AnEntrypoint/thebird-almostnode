import { createHash } from 'node:crypto';
import { chmodSync, constants, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, utimesSync } from 'node:fs';
import { copyFile, open } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { joinGit, packGit, unpackGit } from './git.js';
import { FOLDER, problem } from './google.js';
import { ARCHIVE, archiveLink, GIT_STATE, gitTag, joined, look, nameOf, parentOf, watchTree, within, WORK } from './tree.js';

const POLL_MS = 300_000;
const AGAIN_MS = 30_000;
const FRESH_MS = 3000;
const QUIET_MS = 1000;
const MOST_MS = 30_000;
const GIT_QUIET_MS = 5000;
const HOT = 5;
const HOT_MS = 300_000;
const SLOTS = 6;
const LARGE = 32 * 1024 ** 2;
const LARGE_SLOTS = 3;
const RETRY_MS = 2000;
const CHANGED_MS = 200;
const RETRY_MOST_MS = 600_000;
const HISTORY = 200;
const DAY = 86_400_000;
const HOUR = 3_600_000;
const ARCHIVE_LEAST = 1024 ** 2;
const LOW_ROOM = 0.1;
const ARCHIVE_DAYS = 30;
const TIDY_MS = 600_000;
const TRASH_MS = 7 * DAY;
const FULL_MS = 300_000;
const PLAN_MS = 50;
const PLAN_SHARE = 3;
const SESSIONS = 20;
const ASKED = 40;
const NO_ROOM = 'the disk of this machine is full';
const GONE = new Set(['ENOENT', 'ENOTDIR', 'ESTALE']);
const LINK = 'inode/symlink';
const GIT = 'application/x-thebird-git';
export const HOME = 'application/x-thebird-home';
const SERVICE = 'application/vnd.google-apps.';
const GIT_PACK = /^(.*)\/objects\/pack\/pack-[^/]+$/;
const GIT_INSIDE = /(^|\/)\.git\/(?!state\.tgz$|objects(\/pack(\/pack-[^/]*)?)?$)/;

const localName = (name) => name.replaceAll('/', '\uff0f').replaceAll('\0', '');
const usable = (name) => name !== '' && name !== '.' && name !== '..' && Buffer.byteLength(name) < 256;
const stamp = (at = new Date()) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')} ${String(at.getHours()).padStart(2, '0')}.${String(at.getMinutes()).padStart(2, '0')}`;
const beside = (path, note, taken) => {
  const cut = path.length - (/(?<=[^/])\.\w{1,12}$/.exec(path)?.[0].length ?? 0);
  for (let count = 1; ; count += 1) {
    const made = `${path.slice(0, cut)} (${note}${count > 1 ? ` ${count}` : ''})${path.slice(cut)}`;
    if (!taken(made)) return made;
  }
};

const factsOf = (file) => ({
  id: file.id,
  name: file.name,
  parent: file.parents?.[0] ?? null,
  folder: file.mimeType === FOLDER,
  mime: file.mimeType,
  md5: file.md5Checksum ?? null,
  size: Number(file.size ?? 0),
  mtime: Date.parse(file.modifiedTime),
  made: file.createdTime,
  exec: file.appProperties?.mode === 'x',
  version: Number(file.version ?? 0),
  revision: file.headRevisionId ?? null,
  gone: file.explicitlyTrashed ? 'trashed' : null,
  merged: file.appProperties?.merged ?? null,
});

const older = (a, b) => a.made < b.made || (a.made === b.made && a.id < b.id);

const openQuietly = (file) => open(file, constants.O_RDONLY | constants.O_NOATIME).catch((error) => {
  if (error.code !== 'EPERM') throw error;
  return open(file);
});

const hashOf = async (file) => {
  const hash = createHash('md5');
  const handle = await openQuietly(file);
  await pipeline(handle.createReadStream(), hash);
  return hash.digest('hex');
};

export const createEngine = ({ root, google, store, changed, log, room, pollMs = POLL_MS, quietMs = QUIET_MS, mostMs = MOST_MS, gitQuietMs = GIT_QUIET_MS }) => {
  const { items, settings, together } = store;
  const work = join(root, WORK);
  const busy = new Map();
  const retries = new Map();
  const hot = new Map();
  const due = new Map();
  const history = settings.get('history') ?? [];
  const state = { online: null, stopped: false, waiting: 0, waitingBytes: 0, coming: 0, comingBytes: 0, planned: false, working: Boolean(settings.get('root')), blocked: settings.get('root')?.gone ? 'folder-gone' : null, polledAt: 0, savedAt: settings.get('savedAt') ?? null };
  let noted = false;
  let planMs = 0;
  let timer = null;
  let polling = null;
  let tree = null;

  const watching = async () => {
    tree ??= watchTree({ root, changed: soon, log });
    await tree.ready;
  };
  const setting = (key, value) => settings.set(key, value);
  const top = () => settings.get('root')?.id;
  const conflicts = () => settings.get('conflicts') ?? [];

  const note = (what, path, more = {}) => {
    history.unshift({ at: Date.now(), what, path, ...more });
    history.length = Math.min(history.length, HISTORY);
    noted = true;
  };

  const pathsOf = () => {
    const paths = new Map([[top(), '']]);
    const pathOf = (item, climbing) => {
      if (paths.has(item.id)) return paths.get(item.id);
      const above = items.get(item.parent);
      const folder = item.parent === top() ? '' : above && !climbing.has(item.id) ? pathOf(above, climbing.add(item.id)) : null;
      const name = localName(item.name);
      const path = item.gone || folder === null || !usable(name) || item.mime === HOME ? null : joined(folder, name);
      paths.set(item.id, path);
      return path;
    };
    for (const item of items.values()) pathOf(item, new Set());
    return paths;
  };

  const settle = (item, path, entry, { md5 = item.md5, ...place } = {}) => {
    const now = items.get(item.id) ?? { ...item, gone: 'trashed' };
    const { parent, name } = { ...(now.base?.path === path ? now.base : item), ...place };
    return items.set(item.id, { ...now, base: { path, parent, name, md5, tag: entry.tag, ino: entry.ino, size: entry.size } });
  };
  const basePath = (item) => item.base?.path;
  const placeOf = (parent, name) => (parent === top() ? name : items.get(parent)?.base ? joined(items.get(parent).base.path, name) : null);
  const without = (item, left) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== left));
  const loose = (item) => without(item, 'base');

  const rebase = (from, to) => together(() => {
    for (const item of [...items.values()]) {
      const at = basePath(item);
      if (at === from || (at && within(at, from))) items.set(item.id, { ...item, base: { ...item.base, path: to + at.slice(from.length) } });
    }
  });

  const forget = (path) => together(() => {
    for (const item of [...items.values()]) {
      const at = basePath(item);
      if (at !== path && !(at && within(at, path))) continue;
      if (item.gone) items.delete(item.id);
      else items.set(item.id, loose(item));
    }
  });

  const learn = (file) => {
    const facts = factsOf(file);
    const { base, check, version = 0 } = items.get(file.id) ?? {};
    return facts.version < version ? items.get(file.id) : items.set(file.id, { ...facts, ...(base ? { base } : {}), ...(check ? { check } : {}) });
  };

  const took = (file, check) => {
    const item = learn(file);
    return check || file.trashed ? items.set(item.id, { ...item, check: { ...check, dead: file.trashed } }) : item;
  };

  const same = (entry, base) => entry.tag === base.tag && (entry.kind !== 'file' || entry.ino === base.ino);
  const byPath = () => new Map([...items.values()].filter(basePath).map((item) => [basePath(item), item]));
  const altered = (path, known = byPath()) => [...tree.entries].some(([below, entry]) => entry.kind !== 'folder' && (below === path || within(below, path)) && !(known.has(below) && same(entry, known.get(below).base)));

  const partOf = (item) => join(work, `${item.id}-${item.md5 ?? 'x'}`);
  const matches = (path, tag) => (look(tree.full(path))?.tag ?? null) === tag;

  const read = async (path, entry, mime, copied) => {
    if (entry.kind === 'link') return { size: Buffer.byteLength(entry.target), read: (from, length) => Buffer.from(entry.target).subarray(from, from + length), close() {}, tag: entry.tag, mtime: entry.mtime, ino: entry.ino };
    const git = mime === GIT;
    const file = tree.full(git ? parentOf(path) : path);
    const now = git ? { tag: gitTag(file), mtime: Date.now(), ino: entry.ino } : look(file);
    const steady = () => {
      if ((git ? gitTag(file) : look(file)?.tag) !== now?.tag) throw problem('changed', 'it is being written');
    };
    const taken = git || copied ? join(work, `copy-${String(entry.ino).replace(' ', '-')}`) : null;
    if (taken) {
      mkdirSync(work, { recursive: true });
      await (git ? packGit(file, taken) : copyFile(file, taken));
      steady();
    }
    const handle = await openQuietly(taken ?? file);
    return {
      ...now,
      size: (await handle.stat()).size,
      async read(from, length) {
        const bytes = Buffer.allocUnsafe(length);
        const { bytesRead } = await handle.read(bytes, 0, length, from);
        if (!taken) steady();
        return bytes.subarray(0, bytesRead);
      },
      async close() {
        await handle.close();
        if (taken) rmSync(taken, { force: true });
      },
    };
  };

  const rescue = async (item, path, { id }) => {
    mkdirSync(work, { recursive: true });
    const part = `${partOf(item)}-${id}`;
    await pipeline((await google.downloadRevision(item.id, id)).body, createWriteStream(part));
    if (item.mime === GIT && existsSync(tree.full(parentOf(path)))) return keepBranches(path, part);
    const copy = beside(path, `from Google Drive, ${stamp()}`, (made) => look(tree.full(made)) !== null);
    mkdirSync(tree.full(parentOf(copy)), { recursive: true });
    renameSync(part, tree.full(copy));
    return keptBoth(path, copy);
  };

  const send = async (path, entry, item, job) => {
    const mime = entry.kind === 'git' ? GIT : entry.kind === 'link' ? LINK : undefined;
    const parent = item?.parent ?? (parentOf(path) ? folderAt(parentOf(path)).id : top());
    const source = await read(path, entry, mime, job.again);
    const began = Date.now();
    try {
      if (item && item.md5 && source.size === item.size && entry.kind === 'file' && await hashOf(tree.full(path)) === item.md5) {
        if (item.exec !== entry.exec) learn(await google.update(item.id, { appProperties: { mode: entry.exec ? 'x' : null } }));
        settle(item, path, source);
        return;
      }
      job.size = source.size;
      const info = { modifiedTime: new Date(source.mtime).toISOString(), ...(mime ? { mimeType: mime } : {}), ...(entry.exec || item?.exec ? { appProperties: { mode: entry.exec ? 'x' : null } } : {}), ...(item ? {} : { name: nameOf(path), parents: [parent] }) };
      const key = `${item?.id ?? path} ${source.tag}`;
      const { file, md5 } = await google.upload({ id: item?.id, info, size: source.size, read: source.read, progress: (done) => { job.done = done; changed(); }, session: { get: () => (settings.get('session')?.[key]), set: (url) => setting('session', Object.fromEntries([...Object.entries(settings.get('session') ?? {}).filter(([other]) => other !== key), ...(url ? [[key, url]] : [])].slice(-SESSIONS))) } });
      if (file.md5Checksum !== md5) {
        learn(file);
        throw problem('changed', 'the copy on Google Drive differs, it is sent again');
      }
      const learned = took(file, item?.md5 && { revision: file.headRevisionId, md5: item.md5, sent: md5 });
      settle(learned, (item && basePath(items.get(item.id))) || placeOf(parent, nameOf(path)) || path, source, { md5, ...(item ? {} : { parent, name: nameOf(path) }) });
      note(item ? 'updated' : 'saved', path, { size: source.size });
      setting('savedAt', state.savedAt = Date.now());
      due.delete(path);
      hot.set(path, Date.now() + Math.min(HOT_MS, HOT * (Date.now() - began)));
    } finally {
      await source.close();
    }
  };

  const folderAt = (path) => {
    for (const item of items.values()) if (item.folder && basePath(item) === path) return item;
    throw problem('changed', `the folder ${path} is not on Google Drive yet`);
  };

  const fill = async (item, job) => {
    mkdirSync(work, { recursive: true });
    const part = partOf(item);
    const hash = createHash('md5');
    const have = statSync(part, { throwIfNoEntry: false })?.size ?? 0;
    if (have > 0) await pipeline(createReadStream(part), hash, { end: false });
    job.size = item.size;
    job.done = have;
    if (item.size - have > room().free) throw Object.assign(new Error(NO_ROOM), { code: 'ENOSPC' });
    if (have < item.size) {
      const archived = item.md5 === item.base?.md5 && item.base.tag.startsWith(`link ${ARCHIVE}/${item.id}/`);
      const source = archived ? createReadStream(join(root, item.base.path), { start: have }) : (await google.download(item.id, have)).body;
      await pipeline(source, async function* (chunks) {
        for await (const bytes of chunks) {
          hash.update(bytes);
          job.done += bytes.length;
          changed();
          yield bytes;
        }
      }, createWriteStream(part, { flags: 'a' })).catch((error) => {
        if (error.code !== 'ENOSPC') throw problem('offline', error.message);
        rmSync(part, { force: true });
        throw error;
      });
    } else if (item.size === 0) await (await open(part, 'w')).close();
    if (hash.digest('hex') === item.md5) return part;
    rmSync(part, { force: true });
    learn(await google.get(item.id));
    throw problem('changed', 'it changed on Google Drive while it was fetched');
  };

  const install = (item, path, part, tag) => {
    if (!matches(path, tag)) throw problem('changed', 'it changed here while it was fetched');
    renameSync(part, tree.full(path));
    settle(item, path, tree.refresh(path));
  };

  const linked = (item, path, target, tag) => {
    mkdirSync(work, { recursive: true });
    const made = `${partOf(item)}.link`;
    rmSync(made, { force: true });
    symlinkSync(target, made);
    install(item, path, made, tag);
  };

  const receive = async (item, path, tag, job) => {
    const part = await fill(item, job);
    if (item.mime === GIT) {
      const folder = tree.full(parentOf(path));
      if (tag !== null && tag !== gitTag(folder)) throw problem('changed', 'it changed here while it was fetched');
      await unpackGit(part, folder);
      rmSync(part);
      settle(item, path, { kind: 'git', tag: gitTag(folder), ino: `git ${statSync(folder).ino}`, size: 0 });
      await tree.rescan(parentOf(path));
    } else if (item.mime === LINK) {
      const target = readFileSync(part, 'utf8');
      rmSync(part);
      linked(item, path, target, tag);
    } else {
      chmodSync(part, item.exec ? 0o755 : 0o644);
      utimesSync(part, new Date(), new Date(item.mtime));
      install(item, path, part, tag);
    }
    note(tag === null ? 'fetched' : 'changed on Drive', path, { size: item.size });
  };

  const keptBoth = (path, copy) => {
    setting('conflicts', [...conflicts(), { path, copy, at: Date.now() }]);
    note('kept both versions of', path, { copy });
  };

  const keepBranches = async (path, part) => {
    const remote = `drive-${stamp().replace(' ', '-')}`;
    await joinGit(part, tree.full(parentOf(path)), remote);
    rmSync(part);
    note('kept both versions of', parentOf(parentOf(path)), { copy: `the branches ${remote}/` });
  };

  const keepBoth = (path) => {
    const copy = beside(path, `from this sandbox, ${stamp()}`, (made) => look(tree.full(made)) !== null);
    renameSync(tree.full(path), tree.full(copy));
    if (tree.entries.get(path)?.kind === 'folder') rebase(path, copy);
    tree.remove(path);
    tree.rescan(parentOf(path));
    keptBoth(path, copy);
  };

  const compare = async (item, path, entry, job) => {
    if (entry.kind === 'git') {
      await keepBranches(path, await fill(item, job));
      return settle(item, path, { ...entry, tag: 'joined' });
    }
    const same = entry.kind === 'link' ? createHash('md5').update(entry.target).digest('hex') === item.md5 : entry.kind === 'file' && entry.size === item.size && await hashOf(tree.full(path)) === item.md5;
    if (!matches(path, entry.tag)) throw problem('changed', 'it changed here');
    if (!same) return keepBoth(path);
    if (item.base?.md5 && item.revision) items.set(item.id, { ...items.get(item.id), check: { revision: item.revision, md5: item.base.md5, sent: item.md5 } });
    return settle(item, path, entry);
  };

  const makeFolder = async (path, entry) => {
    const parent = parentOf(path) ? folderAt(parentOf(path)).id : top();
    settle(took(await google.create({ name: nameOf(path), mimeType: FOLDER, parents: [parent] })), placeOf(parent, nameOf(path)) ?? path, entry, { parent, name: nameOf(path) });
  };

  const moveThere = async (item, path) => {
    const parent = parentOf(path) ? folderAt(parentOf(path)).id : top();
    const from = basePath(item);
    took(await google.update(item.id, { name: nameOf(path) }, parent === item.parent ? {} : { add: parent, remove: item.parent }));
    rebase(from, path);
    const now = items.get(item.id);
    items.set(item.id, { ...now, base: { ...now.base, parent, name: nameOf(path) } });
    note('moved', path, { from });
  };

  const dead = async () => {
    await poll();
    throw problem('changed', 'the other folder was deleted on Google Drive');
  };

  const adopt = async (id, from, into) => {
    const file = await google.update(id, {}, { add: into, remove: from });
    if (file.trashed) {
      await google.update(id, {}, { add: from, remove: into });
      await dead();
    }
    if (items.has(id)) learn(file);
  };

  const merge = async (item, into) => {
    for (const { id } of await google.list(`'${item.id}' in parents and trashed=false`)) await adopt(id, item.id, into.id);
    if ((await google.get(into.id)).trashed) await dead();
    learn(await google.update(item.id, { trashed: true, appProperties: { merged: into.id } }));
  };

  const inside = (item, id) => {
    for (let at = items.get(item.parent), left = items.size; at && left > 0; at = items.get(at.parent), left -= 1) {
      if (at.id === id) return true;
      if (at.gone) return false;
    }
    return false;
  };
  const newsIn = ({ id }, path) => [...items.values()].some((other) => !other.folder && !other.gone && (other.md5 !== other.base?.md5 || !within(other.base.path, path)) && inside(other, id));

  const newsAt = async (item, path) => {
    const folders = [...items.values()].filter((other) => other.folder && (other.id === item.id || within(basePath(other) ?? '', path))).map(({ id }) => `'${id}' in parents`);
    for (let from = 0; from < folders.length; from += ASKED) for (const file of await google.list(folders.slice(from, from + ASKED).join(' or '))) if (learn(file).folder && !file.explicitlyTrashed && !basePath(items.get(file.id))) await below(file.id);
    return newsIn(item, path);
  };

  const moveHere = async (item, path) => {
    const from = basePath(item);
    renameSync(tree.full(from), tree.full(path));
    rebase(from, path);
    await tree.rescan(...new Set([parentOf(from), parentOf(path)]));
    note('moved on Drive', path, { from });
  };

  const discard = async (item, path) => {
    if (Date.now() - state.polledAt > FRESH_MS) await poll();
    if (items.get(item.id)?.version !== item.version || (item.folder && await newsAt(item, path))) throw problem('changed', 'it changed on Google Drive');
    items.set(item.id, { ...items.get(item.id), check: { trashed: true } });
    await google.update(item.id, { trashed: true });
    await recheck(items.get(item.id));
  };

  const unseen = async (file, { id, folder, base }) => (file.md5Checksum ?? null) !== base.md5 || (folder && await newsAt({ id }, base.path));

  const alive = async (id) => {
    const file = await google.get(id);
    const kept = file.explicitlyTrashed ? await google.update(id, { trashed: false }) : file;
    learn(kept);
    if (!kept.trashed) return;
    await poll();
    const item = items.get(id);
    if (!item?.base || items.get(item.parent)?.merged) return;
    if (pathsOf().get(id)) throw problem('changed', 'its folder changed on Google Drive');
    if (!await unseen(kept, item)) return items.delete(id);
    learn(await google.update(id, {}, { add: top(), remove: kept.parents[0] }));
    items.set(id, loose(items.get(id)));
  };

  const recheck = async (item) => {
    const { id, base, name, check } = item;
    const path = base?.path ?? name;
    if (check.trashed) {
      const file = await google.get(id);
      const news = base && await unseen(file, item);
      learn(file.explicitlyTrashed && news ? await google.update(id, { trashed: false }) : file);
      if (file.explicitlyTrashed && base && !news) {
        forget(path);
        note('deleted', path);
      }
    }
    if (check.revision) {
      const before = await google.overwritten(id, check.revision);
      if (before && ![check.md5, check.sent].includes(before.md5Checksum)) await rescue(items.get(id), path, before);
      items.set(id, { ...items.get(id), check: { dead: check.dead } });
    }
    if (check.dead) await alive(id);
    if (items.has(id)) items.set(id, without(items.get(id), 'check'));
  };

  const erase = (path) => {
    if (!tree.settled(path) || altered(path)) throw problem('changed', 'it changed here');
    mkdirSync(join(work, 'trash'), { recursive: true });
    renameSync(tree.full(path), join(work, 'trash', `${Date.now()} ${nameOf(path)}`));
    tree.remove(path);
    forget(path);
    note('deleted on Drive', path);
  };

  const duplicate = async (entry, path) => {
    const parent = parentOf(path) ? folderAt(parentOf(path)).id : top();
    const item = took(await google.copy(entry.id, { name: nameOf(path), parents: [parent] }));
    linked(item, path, archiveLink(item, path), entry.tag);
  };

  const wanted = new Map();
  const answered = (id, settle) => {
    wanted.get(id)?.forEach(settle);
    wanted.delete(id);
  };
  const days = () => settings.get('archiveDays') ?? ARCHIVE_DAYS;
  const canArchive = () => existsSync(ARCHIVE);
  const old = (used) => days() > 0 && Date.now() - used > days() * DAY;
  const worthArchiving = (path, size) => size >= ARCHIVE_LEAST && !/(^|\/)\.git\//.test(path);

  const stranded = ({ gone, parent }) => {
    const above = items.get(parent);
    const into = items.get(above?.merged);
    return !gone && above?.gone && above.merged && (!into || (into.gone && !into.merged));
  };

  const plan = () => {
    const { entries } = tree;
    const now = Date.now();
    for (const { id, gone, merged, parent, name, base } of [...items.values()]) {
      const into = gone && base && items.get(merged);
      if (!into || into.base || (into.gone && !into.merged)) continue;
      items.set(into.id, { ...into, base: { ...base, parent, name } });
      items.set(id, loose(items.get(id)));
    }
    const late = [...items.values()].filter(stranded);
    for (const item of [...items.values()].filter(({ id }) => late.some((folder) => folder.id === id || inside(items.get(id), folder.id)))) items.set(item.id, { ...item, gone: 'missing' });
    const paths = pathsOf();
    const known = byPath();
    const strangers = new Map([...entries].filter(([path]) => !known.has(path)).map(([path, { ino }]) => [ino, path]));
    const actions = [];
    const claimed = new Set([...busy.values()].map(({ path }) => path));
    const covered = [];
    let wake = Infinity;
    let waiting = 0;
    let waitingBytes = 0;
    let coming = 0;
    let comingBytes = 0;

    for (const { what, size, done } of busy.values()) {
      if (what === 'upload') [waiting, waitingBytes] = [waiting + 1, waitingBytes + size - done];
      if (what === 'download') [coming, comingBytes] = [coming + 1, comingBytes + size - done];
    }

    const disk = room();
    let spare = disk.free - disk.size * LOW_ROOM - comingBytes;
    const gits = new Set([...items.values()].filter(({ folder, name }) => folder && name === '.git').map(({ id }) => paths.get(id)).filter(Boolean).map(parentOf));
    const inRepository = (path) => {
      for (let at = path; at; ) if (gits.has(at = parentOf(at))) return true;
      return false;
    };
    const mayStay = (path, item) => item.md5 && worthArchiving(path, item.size) && canArchive() && !inRepository(path);

    const later = (at) => (wake = Math.min(wake, at));
    const act = (key, what, path, work, { size = 0, alone = false } = {}) => {
      if (busy.has(key)) return;
      const { until = 0 } = retries.get(key) ?? {};
      if (until > now) later(until);
      else actions.push({ key, what, path, size, alone, work });
    };
    const packsSaved = (git) => tree.childrenOf(`${git}/objects/pack`).every((path) => known.get(path)?.base.tag === entries.get(path).tag);
    const packsHere = (git) => ![...items.values()].some((item) => !item.base && GIT_PACK.exec(paths.get(item.id))?.[1] === git);
    const gitSettled = (path) => {
      const git = GIT_PACK.exec(path)?.[1];
      const item = known.get(`${git}/${GIT_STATE}`);
      return !item || (item.md5 === item.base.md5 && item.base.tag === entries.get(basePath(item))?.tag && !busy.has(item.id));
    };
    const upload = (key, path, entry, item) => {
      waiting += 1;
      waitingBytes += entry.size;
      if (entry.kind === 'git' && !packsSaved(parentOf(path))) return;
      if (!due.has(path)) due.set(path, now + mostMs);
      const ready = Math.max(Math.min(entry.seen + (entry.kind === 'git' ? gitQuietMs : quietMs), due.get(path)), hot.get(path) ?? 0);
      if (ready > now) later(ready);
      else act(key, 'upload', path, (job) => send(path, entry, item, job), { size: entry.size });
    };
    const download = (item, path, tag) => {
      coming += 1;
      comingBytes += item.size;
      spare -= item.size;
      if (item.mime === GIT && !packsHere(parentOf(path))) return;
      act(item.id, 'download', path, (job) => receive(item, path, tag, job), { size: item.size });
    };
    const hasFolder = (path) => path === '' || entries.get(path)?.kind === 'folder';
    const isKnown = (path) => path === '' || known.get(path)?.folder;
    const inPlace = ({ parent }, path) => hasFolder(parentOf(path)) && (parent === top() || basePath(items.get(parent)) === parentOf(path));
    const isCovered = (path) => covered.some((folder) => within(path, folder));
    const fresh = (path) => altered(path, known) || [...entries].some(([below, { kind }]) => kind !== 'folder' && within(below, path) && (known.get(below).check || known.get(below).gone === 'missing' || paths.get(known.get(below).id)));
    const apart = (one, two, path, options) => {
      const { id } = older(one, two) ? two : one;
      act(id, 'move', path, async () => learn(await google.update(id, { name: nameOf(beside(path, 'other', (made) => entries.has(made) || known.has(made) || claimed.has(made))) })), options);
    };
    const lost = (item) => {
      for (let at = item; at; at = items.get(at.parent)) if (at.gone) return at.gone;
      return 'trashed';
    };

    const folderHere = (item, path) => {
      if ((look(tree.full(path))?.kind ?? 'folder') !== 'folder') return later(now + CHANGED_MS);
      mkdirSync(tree.full(path), { recursive: true });
      known.set(path, settle(item, path, tree.refresh(path)));
    };

    if (entries.size === 0 && known.size > 0) {
      note('bringing everything back', '');
      forget('');
      for (const item of [...known.values()]) if (items.has(item.id)) items.set(item.id, loose(item));
      return plan();
    }

    const held = new Set();
    for (const item of items.values()) {
      const above = items.get(item.parent);
      const orphan = !item.gone && above?.gone && items.has(above.merged);
      if (!item.check && !orphan) continue;
      held.add(item.id);
      if (item.folder && item.base) covered.push(basePath(item));
      if (item.check) act(item.id, 'check', basePath(item) ?? item.name, () => recheck(item));
      else act(item.id, 'move', above.name, () => adopt(item.id, above.id, above.merged), { alone: true });
    }

    for (const item of [...known.values()].sort((a, b) => basePath(a).length - basePath(b).length)) {
      const path = basePath(item);
      const entry = entries.get(path);
      const there = paths.get(item.id);
      const { base } = item;
      if (busy.has(item.id) || held.has(item.id) || isCovered(path)) continue;
      if (!entry) {
        const moved = strangers.get(base.ino);
        const found = item.folder ? entries.get(moved)?.kind === 'folder' : entries.get(moved)?.tag === base.tag;
        if (found && claimed.has(moved)) covered.push(path);
        else if (found && there !== null) {
          claimed.add(moved);
          covered.push(path, moved);
          if (isKnown(parentOf(moved))) act(item.id, 'move', moved, () => moveThere(item, moved), { alone: true });
        } else if (there === null) forget(path);
        else if (item.folder ? newsIn(item, path) : item.md5 !== base.md5) {
          items.set(item.id, loose(item));
          known.delete(path);
        } else if (gitSettled(path)) {
          covered.push(path);
          act(item.id, 'delete', path, () => discard(item, path));
        } else later(now + 1000);
        continue;
      }
      if (there === null) {
        if (lost(item) !== 'missing' && item.mime !== GIT && !fresh(path)) {
          claimed.add(path);
          if (gitSettled(path)) act(item.id, 'remove', path, () => erase(path), { alone: true });
        } else items.delete(item.id);
        known.delete(path);
        if (item.folder) covered.push(path);
        later(now + 1000);
        continue;
      }
      if (item.folder !== (entry.kind === 'folder')) {
        act(item.id, 'delete', path, () => discard(item, path));
        covered.push(path);
        claimed.add(path);
        continue;
      }
      if (item.parent !== base.parent || item.name !== base.name || (there !== path && inPlace(item, there))) {
        const holder = known.get(there);
        if (there === path) items.set(item.id, { ...item, base: { ...base, parent: item.parent, name: item.name } });
        else if (entry.kind === 'git' || !inPlace(item, there)) later(now + 1000);
        else if (holder && holder.parent === holder.base.parent && holder.name === holder.base.name && paths.get(holder.id) !== null) apart(item, holder, there, { alone: true });
        else if (look(tree.full(there)) === null && (holder || claimed.has(there))) later(now + 1000);
        else if (look(tree.full(there)) === null) act(item.id, 'move', there, () => moveHere(item, there), { alone: true });
        else if (!holder) keepBoth(there);
        else if (!path.includes(' (moving')) act(item.id, 'move', there, () => moveHere(item, beside(there, 'moving', (made) => look(tree.full(made)) !== null)), { alone: true });
        if (actions.at(-1)?.alone) return { actions, wake, waiting, waitingBytes, coming, comingBytes };
        continue;
      }
      if (item.folder) {
        if (base.ino !== entry.ino) settle(item, path, entry);
        continue;
      }
      if (entry.kind === 'archived' && entry.id === item.id) {
        if (wanted.has(item.id)) download(item, path, entry.tag);
        else if (item.md5 !== base.md5) linked(item, path, archiveLink(item, path), entry.tag);
        else if (entry.tag !== base.tag) settle(item, path, entry);
        continue;
      }
      const here = !same(entry, base);
      const away = item.md5 !== base.md5;
      if (here && away) act(item.id, 'compare', path, (job) => compare(item, path, entry, job), { alone: true });
      else if (away && item.size > spare && mayStay(path, item)) act(item.id, 'link', path, () => linked(item, path, archiveLink(item, path), base.tag));
      else if (away) download(item, path, base.tag);
      else if (here) upload(item.id, path, entry, item);
      else if (base.ino !== entry.ino) settle(item, path, entry);
    }

    const news = [...items.values()].filter((item) => !item.base && paths.get(item.id) && item.id !== top()).sort((a, b) => paths.get(a.id).length - paths.get(b.id).length || (a.made < b.made ? -1 : 1));
    let documents = 0;
    for (const item of news) {
      const path = paths.get(item.id);
      if (item.mime.startsWith(SERVICE) && !item.folder) {
        documents += 1;
        continue;
      }
      if (GIT_INSIDE.test(path) || busy.has(item.id) || held.has(item.id)) {
        claimed.add(path);
        continue;
      }
      const twin = known.get(path) ?? news.find((other) => other !== item && claimed.has(path) && paths.get(other.id) === path);
      const at = twin && paths.get(twin.id);
      if (twin && at !== path && (at === null || !entries.has(path) || inPlace(twin, at))) {
        later(now + 1000);
        continue;
      }
      if (twin && at === path && item.folder && twin.folder) {
        if (known.has(path)) act(item.id, 'move', path, () => (older(item, twin) ? merge(twin, item) : merge(item, twin)), { alone: true });
        continue;
      }
      if (claimed.has(path) || known.has(path)) {
        if (twin && !isCovered(path)) apart(item, twin, path);
        continue;
      }
      claimed.add(path);
      if (!inPlace(item, path)) {
        coming += item.folder ? 0 : 1;
        comingBytes += item.size;
        continue;
      }
      const entry = entries.get(path);
      if (item.folder) {
        if (entry && entry.kind !== 'folder') keepBoth(path);
        folderHere(item, path);
      } else if (entry?.kind === 'archived' && entry.id === item.id) settle(item, path, entry);
      else if (entry) act(item.id, 'compare', path, (job) => compare(item, path, entry, job));
      else if (look(tree.full(path)) !== null) continue;
      else if ((old(item.mtime) || item.size > spare) && mayStay(path, item)) linked(item, path, archiveLink(item, path), null);
      else download(item, path, null);
    }

    for (const [path, entry] of [...entries].sort(([a], [b]) => a.length - b.length)) {
      if (known.has(path) || claimed.has(path) || isCovered(path)) continue;
      const key = `new ${entry.ino}`;
      if (!isKnown(parentOf(path))) {
        waiting += entry.kind === 'folder' ? 0 : 1;
        waitingBytes += entry.size;
      } else if (entry.kind === 'folder') act(key, 'folder', path, () => makeFolder(path, entry));
      else if (entry.kind === 'archived') act(key, 'copy', path, () => duplicate(entry, path));
      else upload(key, path, entry, null);
    }
    return { actions, wake, waiting, waitingBytes, coming, comingBytes, documents };
  };

  const failed = (action, error) => {
    if (GONE.has(error.code)) error.kind = 'changed';
    const asked = error.kind !== 'changed' && wanted.has(action.key);
    if (asked) answered(action.key, ({ reject }) => reject(error));
    const { count = 0 } = retries.get(action.key) ?? {};
    if (error.kind === 'offline') state.online = false;
    else if (error.kind === 'signed-out') state.blocked = 'signed-out';
    else if (error.kind === 'drive-full') state.fullUntil = Date.now() + FULL_MS;
    else {
      if (error.kind === 'missing' && items.has(action.key)) items.set(action.key, { ...without(items.get(action.key), 'check'), gone: 'missing' });
      if (error.code === 'ENOSPC') state.tidy = true;
      if (asked) return;
      retries.set(action.key, { until: Date.now() + Math.min(RETRY_MOST_MS, (error.kind === 'changed' ? CHANGED_MS : RETRY_MS) * 2 ** count), count: count + 1, path: action.path, full: error.code === 'ENOSPC', message: error.code === 'ENOSPC' ? NO_ROOM : error.message, minor: ['changed', 'missing'].includes(error.kind) && count < 5 });
      if (error.kind !== 'changed') log(`${action.what} ${action.path}: ${error.stack}`);
    }
  };

  const start = (action) => {
    const job = { what: action.what, path: action.path, size: action.size, done: 0, began: Date.now(), alone: action.alone, again: retries.has(action.key) };
    busy.set(action.key, job);
    Promise.resolve().then(() => action.work(job)).then(() => {
      retries.delete(action.key);
      if (action.what === 'download') answered(action.key, ({ resolve }) => resolve());
    }, (error) => failed(action, error)).finally(() => {
      busy.delete(action.key);
      soon();
    });
  };

  let planned = null;
  const soon = () => (planned ??= setTimeout(pump, Math.max(PLAN_MS, planMs * PLAN_SHARE)));

  const pump = () => {
    planned = null;
    clearTimeout(timer);
    if (state.stopped || !tree || tree.scanning || !top() || state.blocked === 'folder-gone') return changed();
    if ([...busy.values()].some(({ alone }) => alone)) return changed();
    let next;
    try {
      const began = performance.now();
      next = plan();
      planMs = performance.now() - began;
    } catch (error) {
      log(error.stack);
      timer = setTimeout(pump, RETRY_MS);
      return changed();
    }
    const { actions, wake, ...counts } = next;
    Object.assign(state, counts, { planned: true, working: actions.length + busy.size > 0 || wake <= Date.now() + HOT_MS });
    const alone = actions.find((action) => action.alone);
    if (!state.online || state.blocked) return changed();
    if (settings.get('paused')) actions.filter(({ key }) => wanted.has(key)).forEach(start);
    else if (alone) start(alone);
    else {
      const large = () => [...busy.values()].filter(({ size }) => size > LARGE).length;
      for (const action of actions.sort((a, b) => a.size - b.size)) {
        if (busy.size >= SLOTS) break;
        if (action.size > LARGE && large() >= LARGE_SLOTS) continue;
        if (action.what === 'upload' && (state.fullUntil ?? 0) > Date.now()) continue;
        start(action);
      }
    }
    if (wake < Infinity) timer = setTimeout(pump, Math.max(PLAN_MS, wake - Date.now()));
    if (noted && busy.size === 0) {
      noted = false;
      setting('history', history);
    }
    if (state.tidy) {
      state.tidy = false;
      tidy();
    }
    return changed();
  };

  const below = async (id) => {
    for (const file of await google.list(`'${id}' in parents`)) if (!file.explicitlyTrashed && learn(file).folder) await below(file.id);
  };

  const poll = () => (polling ??= (async () => {
    try {
      const news = await google.changes(settings.get('token')).catch((error) => {
        if (error.kind !== 'refused') throw error;
        return null;
      });
      if (news === null) return await engine.open(top());
      const { changes, token } = news;
      let lost;
      for (const { fileId, file } of changes) if (file?.mimeType === FOLDER && !file.trashed && (!items.has(fileId) || items.get(fileId).gone)) await below(fileId);
      together(() => {
        for (const { fileId, removed, file } of changes) {
          if (fileId === top()) lost = removed || file.trashed;
          if (!removed && file) learn(file);
          else if (items.has(fileId)) items.set(fileId, { ...items.get(fileId), gone: 'missing' });
          const item = items.get(fileId);
          if (item?.gone && !item.base && !item.merged && !item.check) items.delete(fileId);
        }
        if (token !== settings.get('token')) setting('token', token);
        if (lost) {
          setting('root', { ...settings.get('root'), gone: true });
          state.blocked = 'folder-gone';
        }
      });
      if (lost === false && state.blocked) await engine.open(top());
      state.online = true;
      state.polledAt = Date.now();
    } catch (error) {
      if (error.kind === 'signed-out') state.blocked = 'signed-out';
      else state.online = false;
      state.why = error.message;
      throw error;
    }
  })().finally(() => (polling = null)));

  const tick = async () => {
    if (state.stopped || !top() || state.blocked === 'signed-out') return;
    await poll().catch((error) => log(`Google Drive was not reached: ${error.message}`));
    pump();
  };
  const ticking = setInterval(() => {
    if (!state.online || Date.now() - state.polledAt >= pollMs) tick();
  }, Math.min(pollMs, AGAIN_MS));

  const archive = async (item, path) => {
    const entry = tree.refresh(path);
    if (entry?.kind !== 'file' || entry.tag !== item.base.tag || busy.has(item.id)) return 0;
    const there = learn(await google.get(item.id));
    if (there.gone || there.md5 !== item.base.md5 || await hashOf(tree.full(path)) !== there.md5 || busy.has(item.id)) return 0;
    linked(items.get(item.id), path, archiveLink(there, path), entry.tag);
    note('archived', path, { size: entry.size });
    return entry.blocks * 512;
  };

  let tidying = null;
  const tidy = ({ least = 0, idle = days() * DAY } = {}) => (tidying ??= (async () => {
    if (!canArchive() || !top() || state.blocked || !state.online) return 0;
    const { free, size } = room();
    const low = free < size * LOW_ROOM;
    if (existsSync(join(work, 'trash'))) for (const name of readdirSync(join(work, 'trash'))) if (low || Date.now() - parseInt(name) > TRASH_MS) rmSync(join(work, 'trash', name), { recursive: true });
    let need = Math.max(least, low ? size * LOW_ROOM * 2 - room().free : 0);
    let freed = 0;
    const files = [...items.values()].filter((item) => item.base && !item.gone && worthArchiving(item.base.path, item.size)).map((item) => ({ item, path: item.base.path, entry: look(tree.full(item.base.path)) })).filter(({ path, entry }) => entry?.kind === 'file' && !tree.entries.get(path)?.repository).sort((a, b) => a.entry.used - b.entry.used);
    for (const { item, path, entry } of files) {
      const since = Date.now() - entry.used;
      if (!(idle > 0 && since > idle) && !(need > 0 && since > HOUR)) break;
      const got = await archive(item, path);
      need -= got;
      freed += got;
    }
    return freed;
  })().catch((error) => {
    if (error.kind === 'offline') state.online = false;
    else log(error.stack);
    return 0;
  }).finally(() => {
    tidying = null;
    soon();
  }));
  const tidies = setInterval(tidy, TIDY_MS);

  const engine = {
    state,
    busy,
    history,
    settings,
    left: () => [...(tree?.left ?? [])].filter(([, why]) => why === 'ignored').map(([path]) => path),
    problems: () => [...retries].filter(([, { minor }]) => !minor).map(([key, { path, message, full }]) => ({ key, path, message, full })),
    conflicts: () => conflicts().filter(({ copy }) => look(join(root, copy)) !== null),
    dismiss: (copy) => setting('conflicts', conflicts().filter((conflict) => conflict.copy !== copy)),
    archived: () => [...items.values()].filter((item) => item.base?.tag.startsWith(`link ${ARCHIVE}/${item.id}/`)).map((item) => ({ id: item.id, path: item.base.path, size: item.size })),
    saved: () => [...items.values()].filter((item) => item.base && !item.folder && !item.gone).length,
    async open(id) {
      await watching();
      setting('token', await google.now());
      const files = await google.list('trashed=false');
      together(() => {
        const seen = new Set(files.map((file) => learn(file).id));
        for (const item of [...items.values()]) if (!seen.has(item.id)) items.set(item.id, { ...item, gone: item.gone ?? 'missing' });
        setting('root', files.map(factsOf).filter((file) => file.id === id).map(({ id, name }) => ({ id, name }))[0]);
      });
      state.blocked = null;
      Object.assign(state, { planned: false, working: true });
      state.online = true;
      state.polledAt = Date.now();
      pump();
    },
    close() {
      items.clear();
      for (const key of ['root', 'token', 'conflicts', 'session']) settings.delete(key);
      retries.clear();
      Object.assign(state, { working: false, blocked: null });
    },
    async resume() {
      if (state.blocked === 'signed-out') state.blocked = null;
      state.fullUntil = 0;
      retries.clear();
      await tick();
    },
    async take(ids) {
      for (const id of ids) {
        const file = await google.get(id);
        learn(file);
        if (!pathsOf().get(id)) learn(await google.copy(id, { name: file.name, parents: [top()] }));
      }
      soon();
    },
    async want(id, needed = true) {
      const { free, size } = room();
      if (!needed && items.get(id)?.size > free - size * LOW_ROOM) return;
      await new Promise((resolve, reject) => {
        wanted.set(id, [...(wanted.get(id) ?? []), { resolve, reject }]);
        soon();
      });
    },
    tidy,
    poll: tick,
    pump: soon,
    async start() {
      if (!top()) return;
      if (existsSync(work)) for (const name of readdirSync(work)) if (name.startsWith('copy-')) rmSync(join(work, name));
      await watching();
      await tick();
    },
    async stop() {
      state.stopped = true;
      for (const timing of [ticking, tidies]) clearInterval(timing);
      clearTimeout(timer);
      clearTimeout(planned);
      tree?.stop();
      while (busy.size) await new Promise((resolve) => setTimeout(resolve, 20));
    },
  };
  return engine;
};

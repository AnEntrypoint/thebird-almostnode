import { Buffer } from '../shims/buffer.js';
import { createHash } from '../shims/crypto.js';
import { posix } from 'gm-lib';
import { appendFileSync, chmodSync, closeSync, existsSync, flushFs, mkdirSync, mkdtempSync, openPaths, openSync, pendingWrites, readdirSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from './disk.js';
import { joinGit, packGit, unpackGit } from './git.js';
import { FOLDER, problem } from './google.js';
import { ARCHIVE, archiveLink, GIT_STATE, gitTag, GONE, joined, look, nameOf, parentOf, watchTree, within, WORK } from './tree.js';

const { join } = posix;

const DEFAULTS = { pollMs: 300_000, quietMs: 1000, mostMs: 30_000, gitQuietMs: 5000, retryMs: 2000, fullMs: 300_000, secondLookMs: 600_000, least: 1024 ** 2, archiveDays: 30, archive: true };
const AGAIN_MS = 30_000;
const FRESH_MS = 3000;
const HOT = 5;
const HOT_MS = 300_000;
const SLOTS = 6;
const LARGE = 32 * 1024 ** 2;
const LARGE_SLOTS = 3;
const CHANGED_MS = 200;
const RETRY_MOST_MS = 600_000;
const HISTORY = 200;
const DAY = 86_400_000;
const HOUR = 3_600_000;
const LOW_ROOM = 0.1;
const TIDY_MS = 600_000;
const TRASH_MS = 7 * DAY;
const PLAN_MS = 50;
const PLAN_SHARE = 3;
const TICK_MS = 20;
const FORGET_MS = 8 * DAY;
const NAME_MOST = 255;
const PATIENCE = 5;
const ASKED = 40;
const NO_ROOM = 'the storage of this browser is full';
const LINK = 'inode/symlink';
const PLAIN = 'application/octet-stream';
const GIT = 'application/x-thebird-git';
export const HOME = 'application/x-thebird-home';
const SERVICE = 'application/vnd.google-apps.';
const GIT_PACK = /^(.*)\/objects\/pack\/pack-[^/]+$/;
const GIT_INSIDE = /(^|\/)\.git\/(?!state\.tgz$|objects(\/pack(\/pack-[^/]*)?)?$)/;

const NOTED = /( \((?:from (?:this sandbox|Google Drive), \d{4}-\d\d-\d\d \d\d\.\d\d|other|moving)(?: \d+)?\))+(\.\w{1,12})?$/;
const PASSING = new Set(['changed', 'missing', 'taken', 'busy']);
const QUIET = new Set(['work', 'temporary', 'special', 'reproducible', 'ignored', 'mounted']);

const clock = () => performance.now();
const fitting = (name, note = '') => {
  const end = `${note}${/(?<=.)\.\w{1,12}$/.exec(name)?.[0] ?? ''}`;
  const letters = [...name.slice(0, name.length - end.length + note.length)].slice(0, NAME_MOST);
  while (Buffer.byteLength(letters.join('') + end) > NAME_MOST) letters.pop();
  return letters.join('') + end;
};
const localName = (name) => fitting(name.replace(/^\.{0,2}$/, '_$&').replaceAll('/', '\uff0f').replaceAll('\0', ''));
const stamp = (at = new Date()) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')} ${String(at.getHours()).padStart(2, '0')}.${String(at.getMinutes()).padStart(2, '0')}`;
const beside = (path, note, taken) => {
  const name = nameOf(path).replace(NOTED, '$2');
  for (let count = 1; ; count += 1) {
    const made = joined(parentOf(path), fitting(name, ` (${note}${count > 1 ? ` ${count}` : ''})`));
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

const cutOff = (error) => { throw error.code === 'ENOSPC' ? error : problem('offline', error.message); };

const openQuietly = async (file) => {
  const fd = openSync(file);
  return {
    stat: async () => statSync(file),
    read: async (buffer, offset, length, position) => ({ bytesRead: readSync(fd, buffer, offset, length, position) }),
    close: async () => closeSync(fd),
  };
};

const hashOf = async (file) => createHash('md5').update(readFileSync(file)).digest('hex');

const saved = async (file, body, each) => {
  const chunks = [];
  try {
    for await (const bytes of body) {
      each?.(bytes);
      chunks.push(bytes);
    }
  } finally {
    appendFileSync(file, Buffer.concat(chunks));
  }
};

export const createEngine = ({ root, google, store, changed, log, room, may = () => true, ...options }) => {
  const { pollMs, quietMs, mostMs, gitQuietMs, retryMs, fullMs, secondLookMs, least: worth, archiveDays, archive: mayArchive } = { ...DEFAULTS, ...options };
  const { items, settings, sending, buried, together } = store;
  const work = join(root, WORK);
  const makeWork = () => {
    mkdirSync(work, { recursive: true });
    if (!existsSync(join(work, '.gitignore'))) writeFileSync(join(work, '.gitignore'), '*\n');
  };
  const busy = new Map();
  const retries = new Map();
  const hot = new Map();
  const due = new Map();
  const history = settings.get('history') ?? [];
  const state = { online: null, stopped: false, waiting: 0, waitingBytes: 0, coming: 0, comingBytes: 0, planned: false, settling: false, full: false, working: Boolean(settings.get('root')), blocked: settings.get('root')?.gone ? 'folder-gone' : null, polledAt: -Infinity, savedAt: settings.get('savedAt') ?? null };
  let noted = false;
  let leaving = false;
  let fullUntil = 0;
  let lookAt = clock() + secondLookMs;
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
      const path = item.gone || folder === null || item.mime === HOME ? null : joined(folder, name);
      paths.set(item.id, path);
      return path;
    };
    for (const item of items.values()) pathOf(item, new Set());
    return paths;
  };

  const marksOf = ({ tag, ino, ctime, size }) => ({ tag, ino, ctime, size });
  const settle = (item, path, entry) => {
    const now = items.get(item.id) ?? { ...item, gone: 'trashed' };
    const { parent, name } = now.base?.path === path ? now.base : item;
    return items.set(item.id, { ...now, base: { path, parent, name, md5: item.md5, revision: item.revision, ...marksOf(entry) } });
  };
  const basePath = (item) => item.base?.path;
  const placeOf = (parent, name) => (parent === top() ? name : items.get(parent)?.base ? joined(items.get(parent).base.path, name) : null);
  const onDisk = (path) => look(tree.full(path));
  const without = (item, left) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== left));
  const loose = (item) => without(item, 'base');
  const isArchived = ({ id, base }) => Boolean(base?.tag.startsWith(`link ${ARCHIVE}/${id}/`));

  const rebase = (from, to) => together(() => {
    for (const item of [...items.values()]) {
      const at = basePath(item);
      if (at === from || (at && within(at, from))) items.set(item.id, { ...item, base: { ...item.base, path: to + at.slice(from.length) } });
    }
  });

  const drop = (id) => {
    const { gone, version, removed, merged } = items.get(id) ?? {};
    if (gone) buried.set(id, { version, removed, merged, at: Date.now() });
    items.delete(id);
  };
  const outdated = (file) => {
    const was = buried.get(file.id);
    return Boolean(was) && Number(file.version) < was.version + (was.removed ? 1 : 0);
  };
  const listed = async (query) => (await google.list(query)).filter((file) => !outdated(file));

  const forget = (path) => together(() => {
    for (const item of [...items.values()]) {
      const at = basePath(item);
      if (at !== path && !(at && within(at, path))) continue;
      if (item.gone) drop(item.id);
      else items.set(item.id, loose(item));
    }
  });

  const arrived = (item, landed, { trashed }) => {
    const tried = sending.get(item.id);
    if (!tried || !(item.folder || tried.sent.includes(landed.md5))) return item;
    const { base, check } = item;
    const { parent, name, sent } = tried;
    const path = base?.path ?? placeOf(parent, name) ?? tried.path;
    const now = landed.md5 === (sent.at(-1) ?? null);
    if (!busy.has(item.id)) sending.delete(item.id);
    if ([...items.values()].some((other) => other.id !== item.id && basePath(other) === path)) return item;
    return {
      ...item,
      base: { parent, name, ...base, path, md5: landed.md5, revision: landed.revision, ...marksOf(tried), ...(now ? {} : { tag: '' }) },
      ...(trashed || base?.md5 ? { check: { ...check, ...(trashed ? { dead: true } : {}), ...(base?.md5 ? overwrote(item, sent, true) : {}) } } : {}),
    };
  };
  const overwrote = ({ base, check }, sent, sure) => ({ from: check?.sent ? check.from : base.revision, md5: base.md5, sent: [...(check?.sent ?? []), ...sent], sure });

  const doubt = (id, why) => items.has(id) && items.set(id, { ...items.get(id), check: { ...items.get(id).check, [why]: true } });
  const vanished = (id) => {
    sending.delete(id);
    items.set(id, { ...without(items.get(id), 'check'), gone: 'missing', removed: true });
  };
  const prune = (id) => {
    const { gone, base, merged, check } = items.get(id) ?? {};
    if (gone && !base && !merged && !check) drop(id);
  };

  const learn = (file) => {
    const facts = factsOf(file);
    const { base, check, version = 0 } = items.get(file.id) ?? {};
    return facts.version < version ? items.get(file.id) : together(() => items.set(file.id, arrived({ ...facts, ...(base ? { base } : {}), ...(check ? { check } : {}) }, facts, file)));
  };

  const took = (file) => {
    const item = learn(file);
    return file.trashed ? doubt(item.id, 'dead') : item;
  };

  const same = (entry, base) => entry.tag === base.tag && (entry.kind !== 'file' || (entry.ino === base.ino && entry.ctime === base.ctime));
  const byPath = () => new Map([...items.values()].filter(basePath).map((item) => [basePath(item), item]));
  const altered = (path, known = byPath()) => [...tree.entries].some(([below, entry]) => entry.kind !== 'folder' && (below === path || within(below, path)) && !(known.has(below) && same(entry, known.get(below).base)));

  const fits = ({ kind }, { mime }) => (kind === 'link') === (mime === LINK);

  const partOf = (item) => join(work, `${item.id}-${item.md5 ?? 'x'}`);
  const matches = (path, marks) => {
    const now = onDisk(path);
    return now && marks ? same(now, marks) : !now && !marks;
  };

  const read = async (path, entry, mime, copied) => {
    if (entry.kind === 'link') return { size: Buffer.byteLength(entry.target), read: (from, length) => Buffer.from(entry.target).subarray(from, from + length), close() {}, ...entry };
    const git = mime === GIT;
    const file = tree.full(git ? parentOf(path) : path);
    const now = git ? { tag: gitTag(file), mtime: Date.now(), ino: entry.ino } : look(file);
    if (!git && now?.kind !== 'file') throw problem('changed', 'it was replaced');
    const steady = () => {
      if (leaving) throw problem('changed', 'it was stopped');
      if (git ? gitTag(file) !== now.tag : !matches(path, now)) throw problem('changed', 'it is being written');
    };
    const racy = !git && Math.abs(Date.now() - now.ctime) < TICK_MS;
    const taken = git || (copied && room().free > entry.size) ? join(work, `copy-${String(entry.ino).replace(' ', '-')}`) : null;
    if (taken) {
      makeWork();
      await (git ? packGit(file, taken) : writeFileSync(taken, readFileSync(file)));
      steady();
    }
    const handle = await openQuietly(taken ?? file);
    return {
      ...now,
      ...(racy ? { ctime: null } : {}),
      size: (await handle.stat()).size,
      async read(from, length) {
        if (leaving) steady();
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

  const rescue = async (item, path, { id, mime, md5 }) => {
    makeWork();
    const part = `${partOf(item)}-${id}`;
    rmSync(part, { force: true });
    await saved(part, (await google.downloadRevision(item.id, id)).body).catch(cutOff);
    if (await hashOf(part) !== md5) throw problem('changed', 'the older version did not arrive whole');
    if (mime === GIT && existsSync(tree.full(parentOf(path)))) return keepBranches(path, part);
    const copy = beside(outsideFolders(path), `from Google Drive, ${stamp()}`, onDisk);
    mkdirSync(tree.full(parentOf(copy)), { recursive: true });
    if (mime === LINK) symlinkSync(readFileSync(part, 'utf8'), tree.full(copy));
    else renameSync(part, tree.full(copy));
    return keptBoth(path, copy);
  };

  const parentIdOf = (path) => (parentOf(path) ? folderAt(parentOf(path)).id : top());

  const idFor = async (entry, path) => {
    const [id] = [...sending.entries()].find(([one, tried]) => !tried.known && !items.has(one) && tried.ino === entry.ino && (tried.path === path || !tree.entries.has(tried.path))) ?? [];
    if (!id) return google.newId();
    const file = await google.find(id);
    if (!file) return id;
    took(file);
    throw problem('changed', 'it is on Google Drive already');
  };

  const send = async (path, entry, item, job) => {
    const mime = entry.kind === 'git' ? GIT : entry.kind === 'link' ? LINK : undefined;
    const parent = item?.parent ?? parentIdOf(path);
    const source = await read(path, entry, mime, job.tries > 0);
    const began = clock();
    try {
      if (item?.md5 && source.size === item.size && entry.kind === 'file' && fits(entry, item) && await hashOf(tree.full(path)) === item.md5) {
        if (item.exec !== entry.exec) learn(await google.update(item.id, { appProperties: { mode: entry.exec ? 'x' : null } }));
        settle(item, path, source);
        return;
      }
      job.size = source.size;
      const id = item?.id ?? await idFor(entry, path);
      const info = { modifiedTime: new Date(source.mtime).toISOString(), ...(mime || item ? { mimeType: mime ?? (fits(entry, item) ? item.mime : PLAIN) } : {}), ...(entry.exec || item?.exec ? { appProperties: { mode: entry.exec ? 'x' : null } } : {}), ...(item ? {} : { name: nameOf(path), parents: [parent] }) };
      const marks = { path, parent, name: nameOf(path), ...marksOf(source), known: Boolean(item), at: Date.now() };
      const of = JSON.stringify([info, marksOf(source)]);
      const tried = () => sending.get(id) ?? { sent: [], ...marks };
      const session = { get: () => (tried().of === of ? tried().url : null), set: (url) => sending.set(id, { ...tried(), url, of }) };
      const file = await google.upload({ id, known: Boolean(item), info, size: source.size, read: source.read, session, sending: (md5) => {
        sending.set(id, { ...tried(), ...marks, sent: [...tried().sent, md5] });
        return store.durable();
      }, progress: (done) => { job.done = done; changed(); } });
      const whole = !sending.has(id) || sending.get(id).sent.includes(file.md5Checksum);
      took(file);
      if (!whole) throw problem('changed', 'the copy on Google Drive differs');
      const landed = factsOf(file);
      const known = items.get(id);
      if (known.version > landed.version && known.base?.revision !== landed.revision) items.set(id, arrived(known, landed, file));
      sending.delete(id);
      note(item ? 'updated' : 'saved', path, { size: source.size });
      setting('savedAt', state.savedAt = Date.now());
      due.delete(path);
      hot.set(path, clock() + Math.min(HOT_MS, HOT * (clock() - began)));
    } finally {
      await source.close();
    }
  };

  const folderAt = (path) => {
    for (const item of items.values()) if (item.folder && basePath(item) === path) return item;
    throw problem('changed', `the folder ${path} is not on Google Drive yet`);
  };

  const fill = async (item, job) => {
    makeWork();
    const part = partOf(item);
    const hash = createHash('md5');
    const have = statSync(part, { throwIfNoEntry: false })?.size ?? 0;
    if (have > 0) hash.update(readFileSync(part));
    job.size = item.size;
    job.done = have;
    if (item.size - have > room().free) throw Object.assign(new Error(NO_ROOM), { code: 'ENOSPC' });
    if (have < item.size) {
      const source = (await google.download(item.id, have)).body;
      await saved(part, source, (bytes) => {
        if (leaving) throw new Error('it was stopped');
        hash.update(bytes);
        job.done += bytes.length;
        changed();
      }).catch((error) => {
        if (error.code === 'ENOSPC') rmSync(part, { force: true });
        cutOff(error);
      });
    } else if (item.size === 0) writeFileSync(part, '');
    if (hash.digest('hex') === item.md5) return part;
    rmSync(part, { force: true });
    learn(await google.get(item.id));
    throw problem('changed', 'it changed on Google Drive while it was fetched');
  };

  const install = (item, path, part, marks) => {
    if ((byPath().get(path) ?? item).id !== item.id || !matches(path, marks)) throw problem('changed', 'it changed here while it was fetched');
    renameSync(part, tree.full(path));
    return tree.refresh(path);
  };

  const linked = (item, path, target, marks) => {
    makeWork();
    const made = `${partOf(item)}.link`;
    rmSync(made, { force: true });
    symlinkSync(target, made);
    settle(item, path, install(item, path, made, marks));
  };

  const outsideFolders = (path) => {
    if (tree.mounted(path)) throw problem('changed', 'a folder from your computer is there');
    return path;
  };

  const receive = async (item, path, marks, job) => {
    const part = await fill(item, job);
    outsideFolders(path);
    if (item.mime === GIT) {
      const folder = tree.full(parentOf(path));
      await unpackGit(part, folder, marks && marks.tag);
      rmSync(part);
      settle(item, path, { tag: gitTag(folder), ino: `git ${statSync(folder).ino}`, size: 0 });
      await tree.rescan(parentOf(path));
    } else if (item.mime === LINK) {
      const target = readFileSync(part, 'utf8');
      rmSync(part);
      linked(item, path, target, marks);
    } else {
      const { mode = 0o644 } = onDisk(path)?.kind === 'file' ? onDisk(path) : {};
      chmodSync(part, item.exec ? mode | 0o111 : mode & 0o666);
      utimesSync(part, new Date(), new Date(item.mtime));
      const entry = install(item, path, part, marks);
      await flushFs();
      settle(item, path, entry);
    }
    note(marks === null ? 'fetched' : 'changed on Drive', path, { size: item.size });
  };

  const trashPlace = (unsaved = false) => {
    makeWork();
    mkdirSync(join(work, 'trash'), { recursive: true });
    return mkdtempSync(join(work, 'trash', `${Date.now()} ${unsaved ? 'unsaved ' : ''}`));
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
    const copy = beside(path, `from this sandbox, ${stamp()}`, onDisk);
    renameSync(tree.full(path), tree.full(copy));
    if (tree.entries.get(path)?.kind === 'folder') rebase(path, copy);
    tree.remove(path);
    tree.rescan(parentOf(path));
    keptBoth(path, copy);
  };

  const compare = async (item, path, entry, job) => {
    const { sent = [] } = sending.get(item.id) ?? {};
    if (item.base?.md5 && sent.length) items.set(item.id, { ...items.get(item.id), check: { ...items.get(item.id).check, ...overwrote(item, sent, false) } });
    sending.delete(item.id);
    if (entry.kind === 'git') {
      await keepBranches(path, await fill(item, job));
      return settle(item, path, { ...entry, tag: 'joined' });
    }
    const md5 = entry.kind === 'link' ? createHash('md5').update(entry.target).digest('hex') : entry.kind === 'file' ? await hashOf(tree.full(path)) : null;
    if (!matches(path, entry)) throw problem('changed', 'it changed here');
    if (md5 === item.md5 && fits(entry, item)) return settle(item, path, entry);
    if (md5 === null || md5 !== item.base?.md5) {
      items.set(item.id, loose(items.get(item.id)));
      return keepBoth(path);
    }
    return items.set(item.id, { ...items.get(item.id), base: { ...items.get(item.id).base, ...marksOf(entry) } });
  };

  const makeFolder = async (path, entry) => {
    const parent = parentIdOf(path);
    const place = { path, parent, name: nameOf(path) };
    const id = await idFor(entry, path);
    sending.set(id, { ...place, ...marksOf(entry), sent: [], at: Date.now() });
    await store.durable();
    took(await google.create({ id, name: place.name, mimeType: FOLDER, parents: [parent] }));
  };

  const moveThere = async (item, path) => {
    const parent = parentIdOf(path);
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
    for (const { id } of await listed(`'${item.id}' in parents and trashed=false`)) await adopt(id, item.id, into.id);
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
    for (let from = 0; from < folders.length; from += ASKED) for (const file of await listed(folders.slice(from, from + ASKED).join(' or '))) if (learn(file).folder && !file.explicitlyTrashed && !basePath(items.get(file.id))) await below(file.id);
    return newsIn(item, path);
  };

  const moveHere = async (item, path) => {
    const from = basePath(item);
    if (onDisk(path)) throw problem('changed', 'something else came to its place');
    renameSync(tree.full(from), tree.full(outsideFolders(path)));
    rebase(from, path);
    await tree.rescan(...new Set([parentOf(from), parentOf(path)]));
    note('moved on Drive', path, { from });
  };

  const discarded = () => settings.get('discarded') ?? {};
  const discard = async (item, path) => {
    if (clock() - state.polledAt > FRESH_MS) await poll();
    if (items.get(item.id)?.version !== item.version || (item.folder && await newsAt(item, path))) throw problem('changed', 'it changed on Google Drive');
    items.set(item.id, { ...items.get(item.id), check: { trashed: true } });
    if (item.folder) setting('discarded', { ...Object.fromEntries(Object.entries(discarded()).filter(([, at]) => Date.now() - at < DAY)), [item.id]: Date.now() });
    await google.update(item.id, { trashed: true });
    if (items.get(item.id)?.check) await recheck(items.get(item.id));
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

  const inspect = async (item, path, { from, md5, sent, sure }, tries) => {
    const list = await google.revisions(item.id);
    const start = list.findIndex(({ id }) => id === from);
    const ours = (at) => sent.includes(list[at]?.md5);
    const news = list.map((_, at) => at).filter((at) => at > start && ours(at)).slice(start < 0 ? -1 : 0);
    if (sure && news.length === 0 && tries < PATIENCE) throw problem('changed', 'Google Drive does not list the new version yet');
    for (const at of news) if (at - 1 > start && !ours(at - 1) && list[at - 1].md5 !== md5) await rescue(item, path, list[at - 1]).catch((error) => {
      if (tries < PATIENCE || !['missing', 'refused'].includes(error.kind)) throw error;
      note('lost the other version of', path);
    });
  };

  const recheck = async (item, { tries } = { tries: 0 }) => {
    const { id, base, name, check } = item;
    const path = base?.path ?? name;
    if (check.lost) {
      const file = await google.find(id);
      if (!file) return vanished(id);
      learn(file);
    }
    if (check.trashed) {
      const file = await google.get(id);
      const news = base && await unseen(file, item);
      learn(file.explicitlyTrashed && news ? await google.update(id, { trashed: false }) : file);
      if (file.explicitlyTrashed && base && !news) {
        forget(path);
        note('deleted', path);
      }
    }
    if (check.sent) await inspect(items.get(id), path, check, tries);
    if (check.dead) await alive(id);
    if (items.has(id)) items.set(id, without(items.get(id), 'check'));
    return undefined;
  };

  const takeAway = (path, unsaved) => {
    renameSync(tree.full(path), join(trashPlace(unsaved), nameOf(path)));
    tree.remove(path);
    forget(path);
    note('deleted on Drive', path);
  };

  const erase = (path) => {
    if (!tree.settled(path) || altered(path)) throw problem('changed', 'it changed here');
    takeAway(path, [...tree.left].some(([at, why]) => within(at, path) && !['reproducible', 'temporary'].includes(why)));
  };

  const duplicate = async (entry, path) => {
    if (!await google.find(entry.id)) {
      if (!items.has(entry.id) && !buried.has(entry.id)) throw problem('refused', 'Google Drive has no file behind this link');
      if (!matches(path, entry)) throw problem('changed', 'it changed here');
      return takeAway(path);
    }
    const item = took(await google.copy(entry.id, { name: nameOf(path), parents: [parentIdOf(path)] }));
    linked(item, path, archiveLink(item, path), entry);
  };

  const wanted = new Map();
  const answered = (id, settle) => {
    wanted.get(id)?.forEach(settle);
    wanted.delete(id);
  };
  const days = () => settings.get('archiveDays') ?? archiveDays;
  const canArchive = () => mayArchive;
  const old = (used) => days() > 0 && Date.now() - used > days() * DAY;
  const worthArchiving = (path, size) => size >= worth && !/(^|\/)\.git\//.test(path);

  const mergedInto = (id) => {
    const held = items.get(id);
    return held ? held.gone && held.merged : buried.get(id)?.merged;
  };
  const lastOf = (id) => {
    for (const seen = new Set(); id && !seen.has(id) && mergedInto(id); id = mergedInto(id)) seen.add(id);
    return id;
  };
  const stranded = ({ gone, parent }) => {
    const above = items.get(parent);
    const into = items.get(lastOf(above?.merged));
    return !gone && above?.gone && above.merged && (!into || (into.gone && !into.merged));
  };

  const plan = () => {
    const { entries, isLeft } = tree;
    const now = clock();
    for (const { id, gone, merged, parent, name, base } of [...items.values()]) {
      const into = gone && base && items.get(lastOf(merged));
      if (!into || into.base || (into.gone && !into.merged)) continue;
      items.set(id, loose(items.get(id)));
      items.set(into.id, { ...into, base: { ...base, parent, name } });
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
    let settling = [...busy.values()].some(({ what }) => !['upload', 'download'].includes(what));
    const touched = new Set(busy.keys());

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
    const soonAgain = () => {
      settling = true;
      later(now + 1000);
    };
    const held = new Set();
    const mayAct = (key, what) => {
      touched.add(key);
      settling ||= !['upload', 'download'].includes(what);
      const { until = 0 } = retries.get(key) ?? {};
      if (until > now) later(until);
      return !busy.has(key) && until <= now;
    };
    const act = (key, what, path, work, { size = 0, alone = false } = {}) => mayAct(key, what) && actions.push({ key, what, path, size, alone, work });
    const atOnce = (key, what, path, work) => {
      if (!mayAct(key, what)) return;
      try {
        work();
        retries.delete(key);
      } catch (error) {
        failed({ key, what, path }, error);
        later(retries.get(key)?.until ?? now + retryMs);
      }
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
      touched.add(key);
      if (entry.kind === 'git' && !packsSaved(parentOf(path))) return;
      if (!due.has(path)) due.set(path, now + mostMs);
      const ready = Math.max(Math.min(entry.seen + (entry.kind === 'git' ? gitQuietMs : quietMs), due.get(path)), hot.get(path) ?? 0);
      if (ready > now) later(ready);
      else act(key, 'upload', path, (job) => send(path, entry, item, job), { size: entry.size });
    };
    const download = (item, path, marks) => {
      coming += 1;
      comingBytes += item.size;
      spare -= item.size;
      touched.add(item.id);
      if (item.mime === GIT && !packsHere(parentOf(path))) return;
      act(item.id, 'download', path, (job) => receive(item, path, marks, job), { size: item.size });
    };
    const hasFolder = (path) => path === '' || entries.get(path)?.kind === 'folder';
    const isKnown = (path) => path === '' || known.get(path)?.folder;
    const inPlace = ({ parent }, path) => hasFolder(parentOf(path)) && (parent === top() || basePath(items.get(parent)) === parentOf(path));
    const isCovered = (path) => covered.some((folder) => within(path, folder));
    const stuck = ({ id }) => !busy.has(id) && !held.has(id) && paths.get(id) !== null && !inPlace(items.get(id), paths.get(id));
    const fresh = (path) => altered(path, known) || [...entries].some(([below, { kind }]) => kind !== 'folder' && within(below, path) && (known.get(below).check || known.get(below).gone === 'missing' || paths.get(known.get(below).id)));
    const apart = (one, two, path, options) => {
      const { id } = older(one, two) ? two : one;
      act(id, 'move', path, async () => learn(await google.update(id, { name: nameOf(beside(path, 'other', (made) => entries.has(made) || known.has(made) || claimed.has(made))) })), options);
    };
    const lost = (item) => {
      for (let at = item; at; at = items.get(at.parent)) if (at.gone) return at.gone;
      return 'trashed';
    };

    const dropped = (item, path) => {
      if (item.folder ? newsIn(item, path) : item.md5 !== item.base.md5) {
        items.set(item.id, loose(item));
        known.delete(path);
      } else if (gitSettled(path)) {
        covered.push(path);
        act(item.id, 'delete', path, () => discard(item, path));
      } else soonAgain();
    };

    const folderHere = (item, path) => {
      if ((onDisk(path)?.kind ?? 'folder') !== 'folder') return later(now + CHANGED_MS);
      mkdirSync(tree.full(path), { recursive: true });
      known.set(path, settle(item, path, tree.refresh(path)));
    };

    if (entries.size === 0 && known.size > 0 && ![...tree.left.values()].some((why) => why !== 'work' && why !== 'mounted')) {
      note('bringing everything back', '');
      for (const item of known.values()) {
        items.set(item.id, loose(item));
        prune(item.id);
      }
      return plan();
    }

    for (const item of items.values()) {
      const above = items.get(item.parent);
      const orphan = !item.gone && above?.gone && above.merged && items.has(lastOf(above.merged));
      if (!item.check && !orphan) continue;
      held.add(item.id);
      if (item.folder && item.base) covered.push(basePath(item));
      if (item.check) act(item.id, 'check', basePath(item) ?? item.name, (job) => recheck(item, job));
      else act(item.id, 'move', above.name, () => adopt(item.id, above.id, lastOf(above.merged)), { alone: true });
    }

    for (const item of [...known.values()].sort((a, b) => basePath(a).length - basePath(b).length)) {
      const path = basePath(item);
      const entry = entries.get(path);
      const there = paths.get(item.id);
      const { base } = item;
      if (busy.has(item.id) || held.has(item.id) || isCovered(path)) continue;
      if (!entry && isLeft(path)) {
        if (there === null) forget(path);
        covered.push(path);
        continue;
      }
      if (!entry) {
        const moved = strangers.get(base.ino);
        const found = item.folder ? entries.get(moved)?.kind === 'folder' : entries.get(moved)?.tag === base.tag;
        if (found && claimed.has(moved)) covered.push(path);
        else if (found && there !== null) {
          claimed.add(moved);
          covered.push(path, moved);
          if (isKnown(parentOf(moved))) act(item.id, 'move', moved, () => moveThere(item, moved), { alone: true });
        } else if (there === null) forget(path);
        else dropped(item, path);
        continue;
      }
      if (there === null) {
        if (lost(item) !== 'missing' && item.mime !== GIT && !fresh(path)) {
          claimed.add(path);
          if (gitSettled(path)) act(item.id, 'remove', path, () => erase(path), { alone: true });
        } else drop(item.id);
        known.delete(path);
        if (item.folder) covered.push(path);
        soonAgain();
        continue;
      }
      if (there !== path && tree.mounted(there)) {
        items.set(item.id, loose(item));
        known.delete(path);
        soonAgain();
        continue;
      }
      if (item.folder !== (entry.kind === 'folder')) {
        dropped(item, path);
        continue;
      }
      if (item.parent !== base.parent || item.name !== base.name || (there !== path && inPlace(item, there))) {
        const holder = known.get(there);
        if (there === path) items.set(item.id, { ...item, base: { ...base, parent: item.parent, name: item.name } });
        else if (entry.kind === 'git' || !inPlace(item, there)) soonAgain();
        else if (holder && holder.parent === holder.base.parent && holder.name === holder.base.name && paths.get(holder.id) !== null) apart(item, holder, there, { alone: true });
        else if (!onDisk(there) && (holder || claimed.has(there))) soonAgain();
        else if (!onDisk(there)) act(item.id, 'move', there, () => moveHere(item, there), { alone: true });
        else if (!holder) atOnce(item.id, 'move', there, () => keepBoth(there));
        else if (stuck(holder)) act(holder.id, 'move', there, () => moveHere(holder, beside(there, 'moving', onDisk)), { alone: true });
        else if (!path.includes(' (moving')) act(item.id, 'move', there, () => moveHere(item, beside(there, 'moving', onDisk)), { alone: true });
        if (actions.at(-1)?.alone) return { actions, wake, waiting, waitingBytes, coming, comingBytes, settling: true };
        continue;
      }
      if (item.folder) {
        if (base.ino !== entry.ino) settle(item, path, entry);
        continue;
      }
      if (entry.kind === 'archived' && entry.id === item.id) {
        if (wanted.has(item.id) || (item.md5 !== base.md5 && !mayStay(path, item))) download(item, path, entry);
        else if (item.md5 !== base.md5) atOnce(item.id, 'link', path, () => linked(item, path, archiveLink(item, path), entry));
        else if (entry.tag !== base.tag) settle(item, path, entry);
        continue;
      }
      const here = !same(entry, base);
      const away = item.md5 !== base.md5;
      if (here && away) act(item.id, 'compare', path, (job) => compare(item, path, entry, job), { alone: true });
      else if (away && item.size > spare && mayStay(path, item)) atOnce(item.id, 'link', path, () => linked(item, path, archiveLink(item, path), entry));
      else if (away) download(item, path, entry);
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
      if (isLeft(path)) continue;
      if (GIT_INSIDE.test(path) || busy.has(item.id) || held.has(item.id)) {
        claimed.add(path);
        continue;
      }
      const twin = known.get(path) ?? news.find((other) => other !== item && claimed.has(path) && paths.get(other.id) === path);
      const at = twin && paths.get(twin.id);
      if (twin && at !== path && (at === null || !entries.has(path) || inPlace(twin, at))) {
        soonAgain();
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
        atOnce(item.id, 'folder', path, () => {
          if (entry && entry.kind !== 'folder') keepBoth(path);
          folderHere(item, path);
        });
      } else if (entry?.kind === 'archived' && entry.id === item.id) settle(item, path, entry);
      else if (entry) act(item.id, 'compare', path, (job) => compare(item, path, entry, job));
      else if (onDisk(path)) continue;
      else if ((old(item.mtime) || item.size > spare) && mayStay(path, item)) atOnce(item.id, 'link', path, () => linked(item, path, archiveLink(item, path), null));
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
    for (const key of [...retries.keys()]) if (!touched.has(key)) retries.delete(key);
    for (const id of [...wanted.keys()]) if (!touched.has(id)) answered(id, ({ resolve }) => resolve());
    return { actions, wake, waiting, waitingBytes, coming, comingBytes, settling, documents };
  };

  const failed = ({ key, what, path }, error) => {
    const kind = GONE.has(error.code) ? 'changed' : error.kind;
    const full = error.code === 'ENOSPC';
    const asked = kind !== 'changed' && wanted.has(key);
    const { count = 0 } = retries.get(key) ?? {};
    if (asked) answered(key, ({ reject }) => reject(error));
    if (full) state.tidy = true;
    if (kind === 'offline') state.online = false;
    else if (kind === 'signed-out') state.blocked = 'signed-out';
    else if (kind === 'drive-full') fullUntil = clock() + fullMs;
    else if (!asked) {
      if (kind === 'missing') [key, [...items.values()].find((item) => item.folder && basePath(item) === parentOf(path))?.id].forEach((id) => doubt(id, 'lost'));
      if (kind === 'taken') for (const [id, tried] of [...sending.entries()]) if (tried.path === path && !items.has(id)) sending.delete(id);
      retries.set(key, { until: clock() + Math.min(RETRY_MOST_MS, (kind === 'changed' ? CHANGED_MS : retryMs) * 2 ** count), count: count + 1, what, path, full, message: full ? NO_ROOM : error.message, minor: PASSING.has(kind) && count < PATIENCE });
      if (!PASSING.has(kind)) log(`${what} ${path}: ${error.stack}`);
    }
  };

  const start = (action) => {
    const job = { what: action.what, path: action.path, size: action.size, done: 0, began: clock(), alone: action.alone, tries: retries.get(action.key)?.count ?? 0 };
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
    store.save();
    if (state.stopped || leaving || !tree || tree.scanning || !top() || state.blocked === 'folder-gone') return changed();
    if ([...busy.values()].some(({ alone }) => alone) || !may()) return changed();
    let next;
    try {
      const began = clock();
      next = plan();
      planMs = clock() - began;
    } catch (error) {
      log(error.stack);
      timer = setTimeout(pump, retryMs);
      return changed();
    }
    const { actions, wake: first, ...counts } = next;
    Object.assign(state, counts, { planned: true, full: fullUntil > clock(), working: actions.length + busy.size > 0 || first <= clock() + HOT_MS });
    const wake = state.full ? Math.min(first, fullUntil) : first;
    const alone = actions.find((action) => action.alone);
    if (!state.online || state.blocked) return changed();
    if (settings.get('paused')) actions.filter(({ key }) => wanted.has(key)).forEach(start);
    else if (alone) start(alone);
    else {
      const large = () => [...busy.values()].filter(({ size }) => size > LARGE).length;
      for (const action of actions.sort((a, b) => a.size - b.size)) {
        if (busy.size >= SLOTS) break;
        if (action.size > LARGE && large() >= LARGE_SLOTS) continue;
        if (action.what === 'upload' && state.full) continue;
        start(action);
      }
    }
    if (wake < Infinity) timer = setTimeout(pump, Math.max(PLAN_MS, wake - clock()));
    if (pendingWrites()) flushFs().catch((error) => log(`what arrived could not be written: ${error.message}`));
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
    const files = await listed(`'${id}' in parents`).catch((error) => {
      if (error.kind !== 'missing') throw error;
      return [];
    });
    for (const file of files) if (!file.explicitlyTrashed && learn(file).folder) await below(file.id);
  };

  const climb = async (id) => {
    if (!id || id === top() || items.has(id)) return;
    const file = await google.find(id);
    if (file) await climb(learn(file).parent);
  };

  const above = (id) => {
    const found = new Set();
    for (; id && !found.has(id); id = items.get(id)?.parent) found.add(id);
    return found;
  };
  const revive = async (files) => {
    const back = new Set();
    for (const file of files) {
      if (!file || file.explicitlyTrashed) continue;
      const known = items.get(file.id);
      if (known && Number(file.version) <= known.version) continue;
      const written = !known || ((file.md5Checksum ?? null) !== known.md5 && !sending.get(file.id)?.sent.includes(file.md5Checksum));
      const before = above(written ? null : known.parent);
      for (const id of above(file.parents?.[0])) if (discarded()[id] && !before.has(id)) back.add(id);
    }
    for (const id of back) {
      if (await google.find(id)) learn(await google.update(id, { trashed: false }));
      await below(id);
      setting('discarded', without(discarded(), id));
    }
  };

  const rooted = (id, name, gone) => {
    setting('root', { id, name, gone });
    state.blocked = gone ? 'folder-gone' : null;
  };

  const lookAtAll = async (id) => {
    const root = await google.find(id) ?? { trashed: true };
    const files = await listed();
    await revive(files);
    const merged = new Set(files.filter(({ appProperties }) => appProperties?.merged).map((file) => file.id));
    const seen = new Set(files.map((file) => file.id));
    together(() => {
      for (const file of files) if (items.has(file.id) || !file.trashed || merged.has(file.id) || merged.has(file.parents?.[0])) {
        const { gone } = items.get(file.id) ?? {};
        learn(file);
        if (gone === 'missing') doubt(file.id, 'lost');
      }
      for (const item of [...items.values()]) if (!seen.has(item.id) && !item.gone) doubt(item.id, 'lost');
      else prune(item.id);
      for (const [one, { at }] of [...buried.entries()]) if (Date.now() - at > DAY) buried.delete(one);
      for (const [one, { at }] of [...sending.entries()]) if (Date.now() - at > FORGET_MS) sending.delete(one);
      rooted(id, root.name ?? settings.get('root')?.name, root.trashed);
    });
  };

  const openAll = async (id) => {
    const token = await google.now();
    await lookAtAll(id);
    setting('token', token);
    lookAt = clock() + secondLookMs;
  };

  const readNews = async () => {
    const { changes, token } = await google.changes(settings.get('token'));
    for (const { fileId, file } of changes) if (file?.mimeType === FOLDER && !file.trashed && (!items.has(fileId) || items.get(fileId).gone)) await below(fileId);
    for (const { fileId, file } of changes) if (basePath(items.get(fileId) ?? {}) && file && !file.trashed && !changes.some((other) => other.fileId === file.parents?.[0])) await climb(file.parents?.[0]);
    await revive(changes.map(({ file }) => file));
    const { gone } = settings.get('root');
    together(() => {
      for (const { fileId, removed, file } of changes) {
        if (fileId === top()) rooted(fileId, file?.name ?? settings.get('root').name, removed || file.trashed);
        if (!removed && file) learn(file);
        else if (items.has(fileId)) vanished(fileId);
        prune(fileId);
      }
      if (token !== settings.get('token')) setting('token', token);
    });
    if (gone && !settings.get('root').gone) await openAll(top());
    else if (clock() >= lookAt) {
      await lookAtAll(top());
      lookAt = clock() + DAY;
    }
  };

  const reached = () => Object.assign(state, { online: true, polledAt: clock() });

  const poll = () => (polling ??= readNews().catch((error) => {
    if (error.kind !== 'refused') throw error;
    return openAll(top());
  }).then(reached, (error) => {
    if (error.kind === 'signed-out') state.blocked = 'signed-out';
    else state.online = false;
    state.why = error.message;
    throw error;
  }).finally(() => (polling = null)));

  const tick = async () => {
    if (state.stopped || leaving || !top() || state.blocked === 'signed-out') return;
    await poll().catch((error) => log(`Google Drive was not reached: ${error.message}`));
    pump();
  };
  const ticking = setInterval(() => {
    if (!state.online || clock() - state.polledAt >= pollMs) tick();
  }, Math.min(pollMs, AGAIN_MS));

  const archive = async (item, path) => {
    const entry = tree.refresh(path);
    if (entry?.kind !== 'file' || !same(entry, item.base) || busy.has(item.id)) return 0;
    const there = learn(await google.get(item.id));
    if (there.gone || there.md5 !== item.base.md5 || await hashOf(tree.full(path)) !== there.md5 || busy.has(item.id) || openPaths().has(realpathSync(tree.full(path)))) return 0;
    linked(items.get(item.id), path, archiveLink(there, path), entry);
    note('archived', path, { size: entry.size });
    return entry.blocks * 512;
  };

  let tidying = null;
  const tidy = ({ least = 0, idle = days() * DAY } = {}) => (tidying ??= (async () => {
    if (!canArchive() || !top() || state.blocked || !state.online) return 0;
    const { free, size } = room();
    const low = free < size * LOW_ROOM;
    if (existsSync(join(work, 'trash'))) for (const name of readdirSync(join(work, 'trash'))) if ((low && !name.includes(' unsaved ')) || Date.now() - parseInt(name) > TRASH_MS) rmSync(join(work, 'trash', name), { recursive: true });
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
    problems: () => [...[...retries].filter(([, { minor }]) => !minor).map(([key, { what, path, message, full }]) => ({ key, what, path, message, full })), ...[...(tree?.left ?? [])].filter(([, why]) => !QUIET.has(why)).map(([path, message]) => ({ key: path, what: 'upload', path, message, full: false }))],
    conflicts: () => conflicts().filter(({ copy }) => look(join(root, copy)) !== null),
    dismiss: (copy) => setting('conflicts', conflicts().filter((conflict) => conflict.copy !== copy)),
    archived: () => [...items.values()].filter(isArchived).map((item) => ({ id: item.id, path: item.base.path, size: item.size })),
    saved: () => [...items.values()].filter((item) => item.base && !item.folder && !item.gone).length,
    async open(id) {
      await watching();
      await openAll(id);
      Object.assign(reached(), { planned: false, working: true });
      pump();
    },
    async close() {
      leaving = true;
      google.stop();
      while (busy.size || polling) await new Promise((resolve) => setTimeout(resolve, TICK_MS));
      together(() => {
        for (const held of [items, sending, buried]) held.clear();
        for (const key of ['root', 'token', 'conflicts', 'home']) settings.delete(key);
      });
      for (const held of [retries, hot, due]) held.clear();
      Object.assign(state, { planned: false, working: false, blocked: null });
      leaving = false;
    },
    async resume() {
      if (state.blocked === 'signed-out') state.blocked = null;
      fullUntil = 0;
      retries.clear();
      await tick();
    },
    async take(ids) {
      for (const id of ids) {
        const file = await google.get(id);
        learn(file);
        if (!pathsOf().get(id)) learn(await google.copy(id, { name: file.name, parents: [top()] }, Boolean(file.md5Checksum)));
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
      state.stopped = leaving = true;
      google.stop();
      for (const timing of [ticking, tidies]) clearInterval(timing);
      clearTimeout(timer);
      clearTimeout(planned);
      tree?.stop();
      while (busy.size || polling) await new Promise((resolve) => setTimeout(resolve, TICK_MS));
    },
  };
  return engine;
};

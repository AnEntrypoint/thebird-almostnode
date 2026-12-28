import assert from 'node:assert/strict';
import { appendFileSync, closeSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { archiveFolder } from './drive-archive.mjs';
import { until, wait } from './drive-sandbox.mjs';
import { createFakeDrive } from './fake-drive.mjs';

const TOP = 'thebird/box';
const FIXED = new Date('1985-10-26T08:15:00Z');
const NAMES = ['a', 'A', 'b', 'c.txt', 'd', '\u00e9', 'e\u0301'];
const FOLDERS = ['', '', 'x', 'y', 'x/z', 'a'];
const DAY = 86_400_000;

const unlessGone = (work, otherwise) => {
  try {
    return work();
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
    return otherwise;
  }
};
const infoOf = (path) => unlessGone(() => lstatSync(path));

export const randomFrom = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

const HERE = { write: 30, replace: 8, fixed: 8, append: 6, slow: 4, empty: 3, link: 5, old: 4, remove: 9, move: 16, moveFolder: 8, removeFolder: 4, toFolder: 4, toFile: 3 };
const THERE = { write: 40, remove: 12, move: 10, moveFolder: 6, removeFolder: 4, restore: 5, destroy: 3, twin: 4, document: 3, toFolder: 3, toFile: 3 };
const EVENTS = { offline: 8, kill: 10, clock: 3, expire: 3, giveUp: 2, full: 3 };

const drawn = (next, weights) => {
  let at = next() * Object.values(weights).reduce((sum, weight) => sum + weight, 0);
  return Object.keys(weights).find((name) => (at -= weights[name]) < 0);
};

export const planOf = (seed, { steps = 50 } = {}) => {
  const next = randomFrom(seed);
  const pick = (list) => list[Math.floor(next() * list.length)];
  const place = () => [pick(FOLDERS), pick(NAMES)].filter(Boolean).join('/');
  const boxes = seed % 3 === 0 ? 1 : 2;
  const window = seed % 3 === 2;
  return { boxes, steps: Array.from({ length: steps }, (_, at) => {
    const who = next() < 0.12 ? 'event' : window && next() < 0.3 ? 'drive' : Math.floor(next() * boxes);
    const what = drawn(next, who === 'event' ? EVENTS : who === 'drive' ? THERE : HERE);
    const folder = /Folder$/.test(what);
    return { at, who, what, box: Math.floor(next() * boxes), from: folder ? pick(['x', 'y', 'x/z', 'a']) : place(), to: folder ? pick(['x', 'y', 'w', 'y/z', 'x/z/deep']) : place(), large: next() < 0.2, rest: next() < 0.45 ? next() * 260 : 0, later: next() * 400 };
  }) };
};

const weather = (drive, next, rates) => {
  const failure = (code, reason) => new Response(JSON.stringify({ error: { code, message: reason, errors: [{ reason }] } }), { status: code });
  return async (url, how) => {
    if (!rates.on) return drive.fetch(url, how);
    const luck = next();
    const under = (rate) => next() < rate;
    if (luck < 0.04) throw new TypeError('Failed to fetch');
    if (luck < 0.07) return failure(503, 'backendError');
    if (luck < 0.09) return failure(429, 'rateLimitExceeded');
    if (luck < 0.11) return failure(403, 'userRateLimitExceeded');
    const reply = await drive.fetch(url, how);
    if (luck < 0.15) throw new TypeError('the answer was lost');
    if (luck < 0.18) return failure(500, 'backendError');
    if (/upload_id=/.test(url) && under(0.05)) drive.uploads.clear();
    if (/alt=media/.test(url) && under(0.15)) return Object.assign(reply, { cut: under(0.5) ? 'clean' : 'torn' });
    return reply;
  };
};

const machine = async ({ home, fetch, clock, folder, token, options }) => {
  const box = { home, root: join(home, 'workspace'), logged: [], worker: null };
  box.look = () => new Promise((resolve) => {
    if (!box.worker) return resolve({ saved: false, bases: [], text: 'stopped' });
    const { worker } = box;
    const heard = (news) => {
      if (!('saved' in news)) return;
      worker.off('message', heard);
      resolve(news);
    };
    worker.on('message', heard).once('exit', () => heard({ saved: false, bases: [], text: 'stopped' }));
    worker.postMessage({ look: true });
  });
  box.start = async () => {
    if (box.worker) return;
    const worker = box.worker = new Worker(new URL('./drive-worker.mjs', import.meta.url), { workerData: { home, folder, token, ...options } });
    worker.postMessage({ clock: clock() });
    worker.on('error', (error) => box.logged.push(error.stack));
    await new Promise((resolve) => worker.on('exit', resolve).on('message', async ({ ready, ask, url, how }) => {
      if (ready) return resolve();
      if (ask === undefined) return undefined;
      try {
        const reply = await fetch(url, { ...how, body: how.body && Buffer.from(how.body) });
        return worker.postMessage({ answer: ask, status: reply.status, headers: Object.fromEntries(reply.headers), body: new Uint8Array(await reply.arrayBuffer()), cut: reply.cut });
      } catch (error) {
        return worker.postMessage({ answer: ask, error: error.message });
      }
    }));
  };
  box.held = async (act) => {
    const { worker } = box;
    if (!worker) return act();
    const gate = new Int32Array(new SharedArrayBuffer(4));
    await new Promise((resolve) => {
      const heard = ({ held }) => {
        if (!held) return;
        worker.off('message', heard).off('exit', resolve);
        resolve();
      };
      worker.on('message', heard).once('exit', resolve);
      worker.postMessage({ hold: gate });
    });
    try {
      return act();
    } finally {
      Atomics.store(gate, 0, 1);
      Atomics.notify(gate, 0);
    }
  };
  box.kill = async () => {
    const { worker } = box;
    box.worker = null;
    await worker?.terminate();
  };
  await box.start();
  return box;
};

export const chaos = async (seed, { only, engine = {}, say = () => {}, ...how } = {}) => {
  const { boxes: count, steps } = planOf(seed, how);
  const next = randomFrom(seed + 1e6);
  const drive = createFakeDrive({ latency: 2 });
  drive.quietFolders = seed % 2 === 0;
  drive.grain = 16;
  drive.pageMost = seed % 5 === 0 ? 3 : 1000;
  drive.takes = (length) => (next() < 0.2 ? next() * length : length);
  const lagging = seed % 4 === 1;
  const rates = { on: false };
  let clock = 0;
  const fetch = weather(drive, next, rates);
  const folder = drive.folder(TOP);
  const homes = Array.from({ length: count }, () => mkdtempSync(join(tmpdir(), 'thebird-chaos-')));
  const boxes = await Promise.all(homes.map((home) => machine({ home, fetch, clock: () => clock, folder, token: drive.token(), options: { least: 100, small: 48, chunk: 32, retryMs: 50, fullMs: 300, secondLookMs: 1500, ...engine } })));
  if (lagging) Object.assign(drive, { feedLag: () => next() * 300, listLag: () => next() * 300 });
  rates.on = seed % 7 !== 0;

  const written = [];
  const replaced = new Set();
  const trash = [];
  const text = (large) => {
    written.push(`text ${String(written.length).padStart(3, '0')}${large ? ` ${'long '.repeat(30)}` : ''}`);
    return written.at(-1);
  };
  const show = ({ bytes, mimeType }) => (mimeType === 'inode/symlink' ? `link ${bytes}` : bytes?.toString() ?? mimeType);
  const treeThere = (path = TOP) => drive.tree(path, show);
  const contentOf = (path) => {
    const info = infoOf(path);
    if (!info || info.isDirectory()) return null;
    if (!info.isSymbolicLink()) return unlessGone(() => readFileSync(path, 'utf8'), 'gone');
    const target = readlinkSync(path);
    return target.startsWith(archiveFolder) ? drive.files.get(target.slice(archiveFolder.length + 1).split('/')[0])?.bytes?.toString() ?? 'a lost link' : `link ${target}`;
  };
  const contents = (path) => {
    const info = infoOf(path);
    if (!info) return [];
    return info.isDirectory() ? unlessGone(() => readdirSync(path), []).flatMap((name) => (name === '.thebird-drive' ? [] : contents(join(path, name)))) : [contentOf(path)];
  };
  const treeOf = (path, at = '') => Object.assign({}, ...unlessGone(() => readdirSync(path, { withFileTypes: true }), []).filter(({ name }) => name !== '.thebird-drive').map((entry) => (entry.isDirectory() ? treeOf(join(path, entry.name), `${at}${entry.name}/`) : { [at + entry.name]: contentOf(join(path, entry.name)) })));
  const replace = (list) => list.forEach((content) => replaced.add(content));
  const isFolder = (path) => infoOf(path)?.isDirectory() ?? false;

  const here = ({ root }, { what, from, to, large, later }) => {
    const file = join(root, from);
    const inFile = (path) => path.split('/').some((_, at, all) => at > 0 && (infoOf(join(root, ...all.slice(0, at)))?.isDirectory() ?? true) === false);
    if (inFile(from) || inFile(to)) return undefined;
    const fresh = (content, path = file) => {
      if (isFolder(path)) return false;
      replace(contents(path));
      mkdirSync(join(path, '..'), { recursive: true });
      if (infoOf(path)?.isSymbolicLink()) rmSync(path);
      writeFileSync(path, content);
      return true;
    };
    const move = (one, two) => {
      if (contents(one).length === 0 || contents(two).length > 0 || `${two}/`.startsWith(`${one}/`)) return;
      rmSync(two, { recursive: true, force: true });
      mkdirSync(join(two, '..'), { recursive: true });
      renameSync(one, two);
    };
    const acts = {
      write: () => isFolder(file) || fresh(text(large)),
      empty: () => fresh(''),
      link() {
        if (isFolder(file)) return;
        replace(contents(file));
        rmSync(file, { force: true });
        mkdirSync(join(file, '..'), { recursive: true });
        symlinkSync(text(false), file);
        written.push(`link ${written.pop()}`);
      },
      fixed: () => !isFolder(file) && fresh(text(false)) && utimesSync(file, FIXED, FIXED),
      old: () => !isFolder(file) && fresh(text(true)) && utimesSync(file, new Date(Date.now() - 90 * DAY), new Date(Date.now() - 90 * DAY)),
      replace() {
        if (isFolder(file)) return;
        fresh(text(large), join(root, '..', 'new'));
        replace(contents(file));
        mkdirSync(join(file, '..'), { recursive: true });
        renameSync(join(root, '..', 'new'), file);
      },
      append() {
        const old = contentOf(file);
        if (old === null || infoOf(file).isSymbolicLink()) return;
        replaced.add(old);
        appendFileSync(file, text(large));
        written.push(old + written.pop());
      },
      slow() {
        if (isFolder(file) || infoOf(file)?.isSymbolicLink()) return undefined;
        const content = text(true);
        fresh(content.slice(0, 40));
        const handle = openSync(file, 'r+');
        return wait(later).then(() => {
          writeSync(handle, content, 0);
          closeSync(handle);
        });
      },
      remove() {
        if (isFolder(file)) return;
        replace(contents(file));
        rmSync(file, { force: true });
      },
      move: () => isFolder(file) || move(file, join(root, to)),
      moveFolder: () => move(join(root, from), join(root, to)),
      removeFolder() {
        replace(contents(file));
        rmSync(file, { recursive: true, force: true });
      },
      toFolder() {
        if (isFolder(file)) return;
        replace(contents(file));
        rmSync(file, { force: true });
        fresh(text(large), join(file, 'a'));
      },
      toFile() {
        replace(contents(file));
        rmSync(file, { recursive: true, force: true });
        fresh(text(large));
      },
    };
    return acts[what]();
  };

  const below = (id) => [...drive.files.values()].filter(({ parents, trashed }) => !trashed && parents.includes(id)).flatMap((file) => (file.bytes ? [show(file)] : below(file.id)));
  const textAt = (path) => {
    const file = drive.find(path);
    return !file ? [] : file.bytes ? [show(file)] : below(file.id);
  };
  const throughAFile = (where) => where.split('/').some((_, at, all) => at > 2 && !(drive.find(all.slice(0, at).join('/'))?.mimeType.endsWith('.folder') ?? true));
  const there = ({ what, from, to, large }) => {
    const path = `${TOP}/${from}`;
    const target = `${TOP}/${to}`;
    const file = drive.find(path);
    const folder = file?.mimeType.endsWith('.folder');
    const parent = target.slice(0, target.lastIndexOf('/'));
    const write = (where) => {
      if (throughAFile(where) || drive.find(where)?.mimeType.endsWith('.document')) return;
      replace(textAt(where));
      drive.write(where, text(large), new Date(), { mimeType: 'text/plain' });
    };
    const move = () => {
      if (!file || drive.find(target) || `${target}/`.startsWith(`${path}/`) || throughAFile(target)) return;
      drive.folder(parent);
      if (!drive.find(path)) return;
      const { id } = drive.move(path, parent);
      Object.assign(drive.files.get(id), { name: target.slice(target.lastIndexOf('/') + 1) });
    };
    const remove = () => {
      if (!file) return;
      replace(textAt(path));
      trash.push(drive.trash(path));
    };
    const acts = {
      write: () => folder || write(path),
      remove: () => folder || remove(),
      removeFolder: remove,
      move: () => folder || move(),
      moveFolder: move,
      restore: () => drive.files.has(trash.at(-1)) && drive.restore(trash.pop()),
      destroy() {
        if (!file) return;
        replace(textAt(path));
        drive.destroy(path);
      },
      twin() {
        if (!file?.bytes) return;
        const { id } = drive.write(`${path} twin`, text(large));
        drive.files.get(id).name = file.name;
      },
      document: () => file || throughAFile(path) || (from.includes('/') && !drive.find(path.slice(0, path.lastIndexOf('/')))) || drive.document(path),
      toFolder() {
        if (folder || !file) return;
        remove();
        write(`${path}/a`);
      },
      toFile() {
        if (!folder) return;
        remove();
        write(path);
      },
    };
    acts[what]();
  };

  const open = [];
  const events = {
    offline: () => (drive.offline = !drive.offline),
    async kill({ box, later }) {
      await boxes[box].kill();
      open.push(wait(later).then(boxes[box].start));
    },
    clock({ later }) {
      clock = later < 200 ? -DAY * 400 : DAY * 3;
      for (const { worker } of boxes) worker?.postMessage({ clock });
    },
    expire: () => drive.expire(),
    giveUp: () => drive.giveUp(),
    full: () => (drive.limit = drive.limit === Infinity ? 0 : Infinity),
  };

  try {
    for (const step of steps) {
      if (only && !only.includes(step.at)) continue;
      say(step);
      if (step.who === 'event') await events[step.what](step);
      else if (step.who === 'drive') there(step);
      else await boxes[step.who].held(() => here(boxes[step.who], step));
      if (step.rest) await wait(step.rest);
    }
    await Promise.all(open);
    const [wanted] = count === 1 ? [treeOf(boxes[0].root)] : [];
    Object.assign(drive, { offline: false, limit: Infinity });
    rates.on = false;
    let state;
    const sorted = (tree) => Object.entries(tree).map((entry) => JSON.stringify(entry)).sort();
    const documents = () => new Set([...drive.files.values()].filter(({ bytes, mimeType }) => !bytes && !mimeType.endsWith('folder')).map(({ mimeType }) => mimeType));
    let equal = 0;
    await wait(300);
    await until(async () => {
      const online = sorted(treeThere()).filter((entry) => ![...documents()].some((type) => entry.includes(type)));
      state = await Promise.all(boxes.map(async (box) => {
        const tree = sorted(treeOf(box.root));
        const news = await box.look();
        return { ...news, onlyHere: tree.filter((entry) => !online.includes(entry)), onlyThere: online.filter((entry) => !tree.includes(entry)) };
      }));
      const good = state.every(({ saved, onlyHere, onlyThere }) => saved && onlyHere.length + onlyThere.length === 0);
      equal = good ? equal + 1 : 0;
      return equal > 15;
    }, () => JSON.stringify(state, null, 1), 25_000);
    const kept = new Set(Object.values(treeThere()));
    const told = JSON.stringify([state.map(({ history }) => history), treeThere()], null, 1);
    const none = (list, what) => assert.equal(list.length, 0, `${what}: ${JSON.stringify(list)} ${told}`);
    if (wanted) none([[wanted, treeOf(boxes[0].root)], [treeOf(boxes[0].root), wanted]].flatMap(([one, other]) => Object.keys(one).filter((path) => one[path] !== other[path])), 'the files of the only machine were changed');
    none(written.filter((content) => !kept.has(content) && !replaced.has(content)), 'lost');
    for (const [at, { bases, logged }] of state.entries()) {
      none([...boxes[at].logged, ...logged], 'logged');
      none(bases.filter((path, spot) => bases.indexOf(path) !== spot), 'two files at one place');
    }
    const twice = Object.entries(treeThere()).filter(([, content], at, all) => content && !content.startsWith('application/') && all.some(([, other], spot) => spot !== at && other === content));
    return { requests: drive.requests.length, twice };
  } finally {
    await Promise.all(open);
    await Promise.all(boxes.map((box) => box.kill()));
    homes.forEach((home) => rmSync(home, { recursive: true, force: true }));
  }
};

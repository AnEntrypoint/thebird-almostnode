import { parentPort, workerData } from 'node:worker_threads';
import { posix } from 'gm-lib';
import { flushFs } from '../../web/shims/fs.js';
import { ARCHIVE } from '../../web/drive/tree.js';
import { appendFileSync, closeSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync, writeSync } from './drive-disk.mjs';
import { openSandbox, wait } from './drive-sandbox.mjs';

const { join } = posix;
const { token, ...options } = workerData;
const HOME = '/boxes/chaos';
const FIXED = new Date('1985-10-26T08:15:00Z');
const DAY = 86_400_000;
const Real = Date;
const asked = new Map();
let step = 0;

globalThis.Date = class extends Real {
  constructor(...how) {
    super(...(how.length ? how : [Date.now()]));
  }
  static now() {
    return Real.now() + step;
  }
};

const unlessGone = (work, otherwise) => {
  try {
    return work();
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
    return otherwise;
  }
};
const infoOf = (path) => unlessGone(() => lstatSync(path));
const contentOf = (path) => {
  const info = infoOf(path);
  if (!info || info.isDirectory()) return null;
  if (!info.isSymbolicLink()) return unlessGone(() => readFileSync(path, 'utf8'), 'gone');
  const target = readlinkSync(path);
  return target.startsWith(ARCHIVE) ? `archived:${target.slice(ARCHIVE.length + 1).split('/')[0]}` : `link ${target}`;
};
const contents = (path) => {
  const info = infoOf(path);
  if (!info) return [];
  return info.isDirectory() ? unlessGone(() => readdirSync(path), []).flatMap((name) => (name === '.thebird-drive' ? [] : contents(join(path, name)))) : [contentOf(path)];
};
const treeOf = (path, at = '') => Object.assign({}, ...unlessGone(() => readdirSync(path, { withFileTypes: true }), []).filter(({ name }) => name !== '.thebird-drive').map((entry) => (entry.isDirectory() ? treeOf(join(path, entry.name), `${at}${entry.name}/`) : { [at + entry.name]: contentOf(join(path, entry.name)) })));

const here = (root, { what, from, to, large, later }, written, replaced) => {
  const file = join(root, from);
  const text = (big) => {
    written.all.push(`text ${String(written.all.length).padStart(3, '0')}${big ? ` ${'long '.repeat(30)}` : ''}`);
    return written.all.at(-1);
  };
  const replace = (list) => replaced.push(...list);
  const isFolder = (path) => infoOf(path)?.isDirectory() ?? false;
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
      written.all.push(`link ${written.all.pop()}`);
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
      const before = contentOf(file);
      if (before === null || infoOf(file).isSymbolicLink()) return;
      replaced.push(before);
      appendFileSync(file, text(large));
      written.all.push(before + written.all.pop());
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

const fetch = (url, { method, headers, body } = {}) => new Promise((resolve, reject) => {
  asked.set(asked.size, { resolve, reject });
  parentPort.postMessage({ ask: asked.size - 1, url: String(url), how: { method, headers: Object.fromEntries(new Headers(headers)), body } });
});

let box = null;
const does = async ({ action, count }) => {
  const written = { all: Array(count).fill('') };
  const replaced = [];
  await here(box.root, action, written, replaced);
  await flushFs();
  parentPort.postMessage({ done: true, written: written.all.slice(count), replaced });
};
const look = () => {
  const { state, busy } = box?.engine ?? { state: {}, busy: [] };
  const bases = box ? [...box.store.items.values()].map(({ base }) => base?.path).filter(Boolean) : [];
  parentPort.postMessage({ saved: box !== null && state.online === true && !state.blocked && !state.settling && busy.size + state.waiting + state.coming === 0, logged: box?.logged, bases, text: box?.describe(), tree: box ? treeOf(box.root) : {}, history: box?.engine.history.slice(0, 30).map(({ what, path, copy, from }) => [what, path, copy ?? from ?? ''].join(' | ')) });
};

parentPort.on('message', (message) => {
  const { answer, error, status, headers, body, cut, clock } = message;
  if (clock !== undefined) step = clock;
  if (message.action) does(message);
  if (message.look) look();
  if (answer === undefined) return;
  const { resolve, reject } = asked.get(answer);
  asked.set(answer, null);
  if (error) return reject(new TypeError(error));
  resolve(new Response([204, 308].includes(status) ? null : !cut ? body : new ReadableStream({
    start(controller) {
      controller.enqueue(body.subarray(0, Math.ceil(body.length / 2)));
      if (cut === 'clean') controller.close();
      else controller.error(new TypeError('network error'));
    },
  }), { status, headers }));
});

box = await openSandbox({ after() {} }, { fetch, tokenSeconds: 3600, token: () => token }, { ...options, home: HOME });
parentPort.postMessage({ ready: true });

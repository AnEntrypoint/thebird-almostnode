import { posix } from 'gm-lib';
import { flushFs, pendingWrites } from '../../web/shims/fs.js';
import { createEngine } from '../../web/drive/engine.js';
import { createGoogle, FOLDER } from '../../web/drive/google.js';
import { openStore } from '../../web/drive/store.js';
import { diskJournal } from './disk-directory.mjs';
import { existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, sandboxHome } from './drive-disk.mjs';

const { join } = posix;

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const until = async (holds, what, ms = 15_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (await holds()) return;
  throw new Error(`it did not happen in ${ms} ms: ${what()}`);
};

const journals = new Map();
export const journalOf = (home) => {
  if (process.env.THEBIRD_DRIVE_DISK) return diskJournal(`${process.env.THEBIRD_DRIVE_DISK}/journal${home.replaceAll('/', '-')}`);
  if (!journals.has(home)) {
    let text = '';
    journals.set(home, {
      read: () => text,
      append: (more) => (text += more),
      rewrite: (all) => (text = all),
      close() {},
    });
  }
  return journals.get(home);
};

export const treeOf = async (root) => {
  const out = {};
  if (!existsSync(root)) return out;
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    const file = join(entry.parentPath, entry.name);
    const path = file.slice(root.length + 1);
    if (path.startsWith('.thebird-drive')) continue;
    if (entry.isSymbolicLink()) out[path] = readlinkSync(file);
    else if (entry.isFile()) out[path] = readFileSync(file, 'utf8');
  }
  return out;
};

export const openSandbox = async (test, drive, { name = 'box', home = sandboxHome(), fetch = drive.fetch, folder, small, chunk, ...options } = {}) => {
  const root = join(home, 'workspace');
  mkdirSync(root, { recursive: true });
  const logged = [];
  const log = (line) => line.startsWith('Google Drive was not reached') || logged.push(line);
  const store = openStore({ journal: journalOf(home), durable: flushFs, unwritten: pendingWrites, log });
  const account = { get: () => store.settings.get('account'), set: (value) => store.settings.set('account', value) };
  if (!account.get()) {
    const { access_token: access } = JSON.parse(drive.token());
    account.set({ access, refresh: 'refresh-1', expires: Date.now() + drive.tokenSeconds * 1000 });
  }
  const google = createGoogle({ fetch, client: () => ({ id: 'client' }), account, retryMs: 5, small, chunk });
  const engine = createEngine({ root, google, store, changed() {}, log, room: () => ({ free: 1e12, size: 1e12 }), pollMs: 100, quietMs: 50, gitQuietMs: 200, ...options });
  if (!store.settings.get('root')) {
    const make = async () => drive.find(`thebird/${name}`) ?? google.create({ name, mimeType: FOLDER, parents: [(drive.find('thebird') ?? await google.create({ name: 'thebird', mimeType: FOLDER })).id] });
    await engine.open(folder ?? (await make()).id);
  }
  const sandbox = {
    home,
    root,
    engine,
    google,
    store,
    logged,
    path: (path) => join(root, path),
    local: () => treeOf(root),
    remote: () => drive.tree(`thebird/${name}`),
    async stop() {
      if (engine.state.stopped) return;
      await engine.stop();
      await store.close();
    },
    describe: () => JSON.stringify({ state: engine.state, busy: [...engine.busy], problems: engine.problems(), logged: logged.slice(-5) }),
    same: () => until(async () => {
      const { busy, state } = engine;
      return busy.size === 0 && state.waiting + state.coming === 0 && JSON.stringify(Object.entries(await sandbox.local()).sort()) === JSON.stringify(Object.entries(sandbox.remote()).sort());
    }, () => `${sandbox.describe()} here: ${JSON.stringify(Object.keys(drive.tree(`thebird/${name}`)))}`),
  };
  test.after(async () => {
    await sandbox.stop();
    rmSync(home, { recursive: true, force: true });
  });
  await engine.start();
  return sandbox;
};

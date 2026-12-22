import './drive-archive.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { mkdir, readdir, readFile, readlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEngine } from '../../guest/drive/engine.js';
import { createGoogle, FOLDER } from '../../guest/drive/google.js';
import { openStore } from '../../guest/drive/store.js';

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const until = async (holds, what, ms = 15_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (await holds()) return;
  throw new Error(`it did not happen in ${ms} ms: ${what()}`);
};

export const treeOf = async (root) => {
  const out = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true }).catch(() => [])) {
    const file = join(entry.parentPath, entry.name);
    const path = file.slice(root.length + 1);
    if (path.startsWith('.thebird-drive')) continue;
    const content = entry.isSymbolicLink() ? readlink(file) : entry.isFile() ? readFile(file, 'utf8') : null;
    if (content) out[path] = await content.catch(({ code }) => code);
  }
  return out;
};

export const openSandbox = async (test, drive, { name = 'box', home = mkdtempSync(join(tmpdir(), 'thebird-drive-')), fetch = drive.fetch, folder, small, chunk, ...options } = {}) => {
  const root = join(home, 'workspace');
  await mkdir(root, { recursive: true });
  const store = openStore(join(home, 'state/drive.db'));
  const logged = [];
  const log = (line) => line.startsWith('Google Drive was not reached') || logged.push(line);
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
      store.close();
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

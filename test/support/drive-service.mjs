import { flushFs, pendingWrites } from '../../web/shims/fs.js';
import { createService } from '../../web/drive/service.js';
import { openStore } from '../../web/drive/store.js';
import { existsSync, mkdirSync, readFileSync, sandboxHome, writeFileSync } from './drive-disk.mjs';
import { journalOf, until } from './drive-sandbox.mjs';

export const SEED = '{\n  "name": "workspace"\n}\n';

export const start = async (t, drive, { site = { id: 'test.apps.googleusercontent.com' }, home = sandboxHome(), engineOptions, watchMs } = {}) => {
  const root = `${home}/workspace`;
  mkdirSync(root, { recursive: true });
  const seed = { path: `${root}/package.json`, text: SEED };
  if (!existsSync(seed.path)) writeFileSync(seed.path, SEED);
  const lines = [];
  const logged = [];
  const log = (line) => line.startsWith('Google Drive was not reached') || logged.push(line);
  const store = openStore({ journal: journalOf(home), durable: flushFs, unwritten: pendingWrites, log });
  const service = createService({ root, seed, store, log, fetch: drive.fetch, estimate: async () => ({ quota: 1e12, usage: 0 }), publish: (status) => lines.at(-1) !== status.line && lines.push(status.line), watchMs, engineOptions: { pollMs: 100, quietMs: 50, ...engineOptions } });
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await service.stop();
  };
  t.after(stop);
  service.heard({ sandbox: 'default', site: site ?? undefined, ai: { label: 'AI', value: 'No model is set up', level: 'attention' } });
  await service.start();
  const status = () => service.status();
  const act = (name, options) => service.act(name, options);
  const says = (line) => until(() => line.test(status().line), () => status().line);
  return { home, root, service, status, act, says, lines, logged, stop, read: (path) => readFileSync(`${root}/${path}`, 'utf8') };
};

export const connected = async (t, drive, how) => {
  const made = await start(t, drive, how);
  await made.act('connect');
  drive.allowed = true;
  await made.says(/^Everything is saved to Google Drive\.$/);
  return made;
};

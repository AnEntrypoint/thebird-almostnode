import { posix } from 'gm-lib';
import { existsSync, inFolder, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from './disk.js';
import { createEngine } from './engine.js';
import { createGoogle, FOLDER, problem } from './google.js';
import { forgetAbandoned, restoring } from './restore.js';
import { describe } from './status.js';
import { WORK } from './tree.js';

const { join } = posix;
const SAY_MS = 250;
const ROOM_MS = 10_000;
const WATCH_MS = 5000;
const SHOWN = 100;
const HOMES = "appProperties has { key='thebird' and value='home' } and trashed=false";
const SANDBOXES = "appProperties has { key='thebird' and value='sandbox' } and trashed=false";
const CHECKING = { label: 'AI', value: 'Checking', level: 'busy' };
const CLIENT_ID = /^[\w.-]+\.apps\.googleusercontent\.com$/;

export const createService = ({ root, store, fetch, estimate, seed, online = () => true, publish, log, engineOptions, watchMs = WATCH_MS }) => {
  const { settings } = store;
  const facts = { ai: CHECKING, sandbox: 'Sandbox', hidden: false, code: null, failed: null, sandboxes: null, opening: false };
  const client = () => settings.get('client') ?? settings.get('site');
  const google = createGoogle({ fetch, client, account: { get: () => settings.get('account'), set: (value) => settings.set('account', value) } });
  let space = { free: 1e12, size: 1e12 };
  let said = '';
  let saying = null;
  let archived = { at: -Infinity };

  const say = () => {
    saying ??= setTimeout(() => {
      saying = null;
      const now = JSON.stringify(status());
      if (now === said) return;
      said = now;
      publish(JSON.parse(now));
    }, SAY_MS);
  };

  let held = false;
  const engine = createEngine({ root, google, store, changed: say, log, room: () => space, archiveDays: 0, may: () => mayPlan(), ...engineOptions });

  const archive = () => {
    if (performance.now() - archived.at > SAY_MS * 4) {
      const list = engine.archived();
      archived = { at: performance.now(), value: { count: list.length, bytes: list.reduce((sum, { size }) => sum + size, 0), list: list.sort((a, b) => b.size - a.size).slice(0, SHOWN) } };
    }
    return archived.value;
  };

  const status = () => describe({
    ...facts,
    internet: online(),
    client: client(),
    ownClient: Boolean(settings.get('client')),
    picker: client()?.picker ?? null,
    opening: facts.opening || Boolean(settings.get('rejoin')),
    account: settings.get('account'),
    root: settings.get('root'),
    link: settings.get('root') ? `https://drive.google.com/drive/folders/${settings.get('root').id}` : null,
    about: settings.get('about') ?? null,
    state: engine.state,
    blocked: engine.state.blocked,
    paused: Boolean(settings.get('paused')),
    waiting: { files: engine.state.waiting, bytes: engine.state.waitingBytes },
    coming: { files: engine.state.coming, bytes: engine.state.comingBytes },
    documents: engine.state.documents ?? 0,
    transfers: [...engine.busy.values()].filter(({ what }) => what === 'upload' || what === 'download').map(({ what, path, size, done, began }) => ({ what, path, size, done, speed: Math.round((done * 1000) / Math.max(1, performance.now() - began)) })),
    history: engine.history.slice(0, SHOWN),
    conflicts: engine.conflicts(),
    problems: engine.problems(),
    archived: archive(),
    saved: engine.saved(),
    days: settings.get('archiveDays') ?? 0,
    left: engine.left().slice(0, SHOWN),
    room: space,
  });

  const measure = async () => {
    const { quota, usage } = await estimate();
    space = { free: Math.max(0, quota - usage), size: quota };
    say();
  };

  const account = async () => {
    const { user, storageQuota } = await google.about();
    settings.set('about', { name: user.displayName, mail: user.emailAddress, used: Number(storageQuota.usage), limit: Number(storageQuota.limit ?? 0) });
  };

  const makeSandbox = async (name) => {
    const [folder] = await google.list(HOMES);
    const parent = folder ?? await google.create({ name: 'thebird', mimeType: FOLDER, appProperties: { thebird: 'home' } });
    return google.create({ name, mimeType: FOLDER, parents: [parent.id], appProperties: { thebird: 'sandbox' } });
  };

  const untouched = (name) => name === WORK || (seed && join(root, name) === seed.path && readFileSync(seed.path, 'utf8') === seed.text);
  const unused = () => !existsSync(root) || readdirSync(root).every(untouched);

  const marker = join(root, WORK, 'sandbox');
  const mark = () => {
    if (!settings.get('mark')) settings.set('mark', crypto.randomUUID());
    mkdirSync(join(root, WORK), { recursive: true });
    writeFileSync(marker, settings.get('mark'));
  };
  const erased = () => Boolean(settings.get('mark')) && !(existsSync(marker) && String(readFileSync(marker, 'utf8')) === settings.get('mark'));

  const open = async (id) => {
    facts.opening = true;
    say();
    try {
      if (seed && existsSync(seed.path) && unused() && (await google.list(`'${id}' in parents and name='${posix.basename(seed.path)}' and trashed=false`)).length) rmSync(seed.path);
      mark();
      await engine.open(id);
      settings.delete('rejoin');
      facts.sandboxes = null;
    } finally {
      facts.opening = false;
    }
  };

  const choose = async () => {
    facts.opening = true;
    say();
    try {
      await account();
      const list = await google.list(SANDBOXES);
      facts.sandboxes = list.map(({ id, name, modifiedTime }) => ({ id, name, at: Date.parse(modifiedTime) })).sort((a, b) => b.at - a.at);
    } finally {
      facts.opening = false;
    }
    const same = facts.sandboxes.find(({ name }) => name === facts.sandbox);
    if (same && unused()) await open(same.id);
    if (facts.sandboxes?.length === 0) await open((await makeSandbox(facts.sandbox)).id);
  };

  let rejoining = null;
  const rejoin = () => (rejoining ??= (async () => {
    await closing;
    if (settings.get('rejoin') && settings.get('account') && !restoring()) await open(settings.get('rejoin'));
  })().catch((error) => {
    if (error.kind === 'signed-out') google.leave();
    log(`Google Drive was not reached: ${error.message}`);
  }).finally(() => {
    rejoining = null;
    say();
  }));

  let closing = null;
  const startOver = () => {
    settings.set('rejoin', settings.get('root').id);
    closing = engine.close().finally(() => {
      closing = null;
    });
    return closing;
  };

  let returning = null;
  const bringBack = () => (returning ??= startOver().then(rejoin).catch((error) => log(error.stack)).finally(() => {
    returning = null;
  }));

  const mayPlan = () => {
    held = restoring();
    if (held || inFolder(root)) return false;
    if (!settings.get('root') || !erased()) return true;
    bringBack();
    return false;
  };

  const connect = async () => {
    if (facts.code?.expires > Date.now()) return;
    if (!client()) throw problem('refused', 'Google Drive needs a client ID first');
    facts.failed = null;
    const mine = facts.code = await google.start();
    google.finish(mine, () => facts.code !== mine).then(async (allowed) => {
      if (!allowed) return;
      facts.code = null;
      if (settings.get('root')) await engine.resume();
      else if (settings.get('rejoin')) await rejoin();
      else await choose();
    }).catch((error) => {
      if (facts.code === mine) facts.code = null;
      facts.failed = error.message;
      log(error.stack);
    }).finally(say);
  };

  const actions = {
    connect,
    cancel: () => {
      facts.code = null;
    },
    client({ id, secret, picker }) {
      if (!CLIENT_ID.test(id ?? '') || !secret) throw problem('refused', 'A client ID ends with .apps.googleusercontent.com and comes with a client secret');
      settings.set('client', { id, secret, picker });
    },
    'forget-client': () => settings.delete('client'),
    choose,
    open: ({ id }) => open(id),
    create: async ({ name }) => open((await makeSandbox(String(name ?? '').trim() || facts.sandbox)).id),
    'leave-folder': async () => {
      await engine.close();
      await choose();
    },
    pause: () => settings.set('paused', true),
    async 'go-on'() {
      settings.delete('paused');
      await engine.resume();
    },
    resume: () => engine.resume(),
    async disconnect() {
      await engine.close();
      google.leave();
      settings.delete('about');
      settings.delete('rejoin');
    },
    tidy: async () => ({ freed: await engine.tidy({ least: Infinity }) }),
    days: ({ days }) => settings.set('archiveDays', Math.max(0, Math.min(3650, Math.round(Number(days)) || 0))),
    dismiss: ({ copy }) => engine.dismiss(copy),
    async fetch({ id, needed = true }) {
      if (!engine.state.online || engine.state.blocked) throw problem('offline', 'offline');
      await engine.want(id, needed);
    },
    pick: ({ ids }) => engine.take(ids),
  };

  let seen = null;
  let looking = false;
  const watch = async () => {
    await forgetAbandoned();
    if (held && !restoring()) {
      held = false;
      engine.pump();
    }
    if (settings.get('rejoin')) return rejoin();
    const folder = settings.get('root')?.id;
    if (looking || !folder || !settings.get('token') || settings.get('paused') || engine.state.blocked || !engine.state.online) return;
    looking = true;
    try {
      if (seen?.folder !== folder) seen = { folder, token: settings.get('token') };
      const { changes, token } = await google.changes(seen.token);
      seen.token = token ?? seen.token;
      if (changes.length) engine.poll();
    } catch (error) {
      seen = null;
      log(`Google Drive was not reached: ${error.message}`);
    } finally {
      looking = false;
    }
  };

  const measuring = setInterval(() => measure().catch((error) => log(error.message)), ROOM_MS);
  const watching = setInterval(watch, watchMs);

  return {
    engine,
    status,
    say,
    async act(name, options = {}) {
      if (!Object.hasOwn(actions, name)) throw problem('refused', `there is no action ${name}`);
      try {
        const result = await actions[name](options);
        return result?.freed === undefined ? {} : result;
      } catch (error) {
        if (!error.kind && !error.code) log(error.stack);
        throw error.kind === 'offline' ? problem('offline', 'Google Drive cannot be reached right now.') : error;
      } finally {
        say();
      }
    },
    heard({ ai, sandbox, hidden, client: own, site }) {
      if (ai) facts.ai = ai;
      if (sandbox) facts.sandbox = sandbox;
      if (site) settings.set('site', site);
      if (own) settings.set('client', own);
      if (facts.hidden && hidden === false) engine.poll();
      if (hidden !== undefined) facts.hidden = hidden;
      say();
    },
    back() {
      engine.poll();
      say();
    },
    async start() {
      await measure().catch((error) => log(error.message));
      await forgetAbandoned();
      if (settings.get('root') && erased()) await startOver();
      await engine.start();
      await rejoin();
      if (settings.get('account') && !settings.get('root') && !settings.get('rejoin')) await choose();
      say();
    },
    async stop() {
      clearInterval(measuring);
      clearInterval(watching);
      clearTimeout(saying);
      await engine.stop();
      await store.close();
    },
  };
};

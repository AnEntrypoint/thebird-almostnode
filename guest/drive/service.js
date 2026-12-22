import { existsSync, readdirSync, readFileSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { once } from 'node:events';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { pageFetch, pageWatch } from './browser.js';
import { createEngine, HOME } from './engine.js';
import { createGoogle, FOLDER, problem } from './google.js';
import { createHome } from './home.js';
import { describe } from './status.js';
import { openStore } from './store.js';
import { WORK } from './tree.js';

const { get } = process.getBuiltinModule('node:http');
const SAY_MS = 250;
const LOOK_MS = 60_000;
const HOME_MS = 600_000;
const ANSWER_MS = 2000;
const SHOWN = 100;
const NEIGHBOURS = [['AI', 7272], ['Agents', 7271]];
const HOMES = "appProperties has { key='thebird' and value='home' } and trashed=false";
const SANDBOXES = "appProperties has { key='thebird' and value='sandbox' } and trashed=false";

const log = (line) => console.log(`${new Date().toISOString()} ${line}`);

const siteClient = () => {
  try {
    return JSON.parse(readFileSync(new URL('client.json', import.meta.url), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
};

export const createService = ({ root, home, state, fetch, watchPage, neighbours = NEIGHBOURS, site = siteClient(), working, engineOptions, lookMs = LOOK_MS }) => {
  const store = openStore(join(state, 'drive.db'));
  const connected = join(state, 'connected');
  const { settings, items } = store;
  const client = () => settings.get('client') ?? site;
  const keepAccount = (value) => {
    settings.set('account', value);
    watch();
  };
  const google = createGoogle({ fetch, client, account: { get: () => settings.get('account'), set: keepAccount } });
  const facts = { code: null, failed: null, sandboxes: null, opening: false, page: {}, services: [] };
  const listeners = new Set();
  let said = '';
  let saying = null;
  let marked = false;
  let archived = { at: 0 };

  const mark = () => {
    const now = engine.state.working && facts.page.online !== false && !engine.state.blocked && !settings.get('paused') && !(engine.state.fullUntil > Date.now());
    if (now === marked) return;
    marked = now;
    if (now) writeFileSync(working, '');
    else rmSync(working, { force: true });
  };

  const say = () => {
    mark();
    saying ??= setTimeout(() => {
      saying = null;
      const now = JSON.stringify(status());
      if (now === said) return;
      said = now;
      for (const listener of listeners) listener.write(`data: ${now}\n\n`);
    }, SAY_MS);
  };

  const room = () => {
    const { bavail, blocks, bsize } = statfsSync(root);
    return { free: Math.min(bavail * bsize, facts.page.quota - facts.page.usage || Infinity), size: blocks * bsize };
  };

  const engine = createEngine({ root, google, store, changed: say, log, room, ...engineOptions });
  const programs = createHome({ folder: home, work: join(root, WORK), google, settings, top: () => settings.get('root')?.id });

  const archive = () => {
    if (Date.now() - archived.at > SAY_MS * 4) {
      const list = engine.archived();
      archived = { at: Date.now(), value: { count: list.length, bytes: list.reduce((sum, { size }) => sum + size, 0), list: list.sort((a, b) => b.size - a.size).slice(0, SHOWN) } };
    }
    return archived.value;
  };

  const status = () => describe({
    ...facts,
    internet: facts.page.online ?? null,
    client: client(),
    ownClient: Boolean(settings.get('client')),
    picker: client()?.picker ?? null,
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
    transfers: [...engine.busy.values()].filter(({ what }) => what === 'upload' || what === 'download').map(({ what, path, size, done, began }) => ({ what, path, size, done, speed: Math.round((done * 1000) / Math.max(1, Date.now() - began)) })),
    history: engine.history.slice(0, SHOWN),
    conflicts: engine.conflicts(),
    problems: engine.problems(),
    archived: archive(),
    saved: engine.saved(),
    days: settings.get('archiveDays') ?? 30,
    home: settings.get('home')?.at ?? null,
    left: engine.left().slice(0, SHOWN),
    room: room(),
    pageNetwork: existsSync('/run/thebird/page-network'),
  });

  const neighbour = async ([label, port]) => {
    try {
      const [reply] = await once(get({ host: '127.0.0.1', port, path: '/status.json', signal: AbortSignal.timeout(ANSWER_MS) }), 'response');
      const said = await text(reply);
      if (reply.statusCode !== 200) return { label, value: 'Running, but it does not say how it is' };
      const { line, level } = JSON.parse(said);
      return { label, value: line, level };
    } catch {
      return { label, value: 'Not started' };
    }
  };

  const look = async () => {
    facts.services = await Promise.all(neighbours.map(neighbour));
    say();
  };

  let unwatch = null;
  const watch = () => {
    unwatch?.();
    unwatch = watchPage({
      place: () => (settings.get('account') && engine.state.blocked !== 'signed-out' ? { TOKEN: settings.get('account').access, SINCE: settings.get('token') ?? '' } : { TOKEN: '', SINCE: '' }),
      heard(page) {
        if (page.hidden && !facts.page.hidden) saveHome();
        facts.page = page;
        if (page.changed || (page.online && engine.state.online === false)) engine.poll();
        say();
      },
    });
  };

  let saving = null;
  const saveHome = () => (saving ??= (async () => {
    if (!settings.get('root') || settings.get('paused') || engine.state.blocked || !engine.state.online) return;
    await programs.save().catch((error) => log(`the settings of the programs were not saved: ${error.message}`));
    say();
  })().finally(() => (saving = null)));

  const account = async () => {
    const { user, storageQuota } = await google.about();
    settings.set('about', { name: user.displayName, mail: user.emailAddress, used: Number(storageQuota.usage), limit: Number(storageQuota.limit ?? 0) });
  };

  const makeSandbox = async (name) => {
    const [folder] = await google.list(HOMES);
    const parent = folder ?? await google.create({ name: 'thebird', mimeType: FOLDER, appProperties: { thebird: 'home' } });
    return google.create({ name, mimeType: FOLDER, parents: [parent.id], appProperties: { thebird: 'sandbox' } });
  };

  const open = async (id) => {
    facts.opening = true;
    say();
    try {
      await engine.open(id);
      watch();
      const saved = [...items.values()].find((item) => item.mime === HOME && item.parent === id && !item.gone);
      if (saved) await programs.restore(saved).catch((error) => log(`the settings of the programs were not brought back: ${error.stack}`));
      facts.sandboxes = null;
    } finally {
      facts.opening = false;
    }
    saveHome();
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
    const same = facts.sandboxes.find(({ name }) => name === facts.page.sandbox);
    if (same && readdirSync(root).every((name) => name === WORK)) await open(same.id);
    if (facts.sandboxes?.length === 0) await open((await makeSandbox(facts.page.sandbox ?? hostname())).id);
  };

  const connect = async () => {
    if (facts.code?.expires > Date.now()) return;
    facts.failed = null;
    const mine = facts.code = await google.start();
    google.finish(mine, () => facts.code !== mine).then(async (allowed) => {
      if (!allowed) return;
      facts.code = null;
      writeFileSync(connected, '');
      if (settings.get('root')) await engine.resume();
      else await choose();
    }).catch((error) => {
      if (facts.code === mine) facts.code = null;
      facts.failed = error.message;
      log(error.stack);
    }).finally(say);
  };

  const actions = {
    connect,
    cancel: () => (facts.code = null),
    client({ id, secret, picker }) {
      if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) throw problem('refused', 'A client ID ends with .apps.googleusercontent.com');
      settings.set('client', { id, secret, picker });
    },
    'forget-client': () => settings.delete('client'),
    choose,
    open: ({ id }) => open(id),
    create: async ({ name }) => open((await makeSandbox(String(name).trim() || 'Sandbox')).id),
    'leave-folder': async () => {
      engine.close();
      await choose();
    },
    pause: () => settings.set('paused', true),
    async 'go-on'() {
      settings.delete('paused');
      await engine.resume();
    },
    resume: async () => {
      await engine.resume();
      await look();
    },
    async disconnect() {
      rmSync(connected);
      engine.close();
      google.leave();
      settings.delete('about');
      settings.delete('home');
    },
    tidy: async () => ({ freed: await engine.tidy({ least: Infinity }) }),
    days: ({ days }) => settings.set('archiveDays', Math.max(0, Math.min(3650, Math.round(Number(days))))),
    look,
    dismiss: ({ copy }) => engine.dismiss(copy),
    async fetch({ id, needed = true }) {
      if (!engine.state.online || engine.state.blocked) throw problem('offline', 'offline');
      await engine.want(id, needed);
    },
    pick: ({ ids }) => engine.take(ids),
  };

  const respond = async (pathname, request, response) => {
    const answer = (code, value) => response.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(value));
    if (pathname === '/do' && request.method === 'POST' && request.headers['content-type'] === 'application/json') {
      try {
        const { name, ...options } = JSON.parse(await text(request));
        if (!Object.hasOwn(actions, name)) return answer(404, { error: `there is no action ${name}` });
        const result = await actions[name](options);
        answer(200, { ok: true, ...(result?.freed === undefined ? {} : result) });
      } catch (error) {
        if (!error.kind && !error.code) log(error.stack);
        answer(error.code === 'ENOSPC' ? 507 : 409, { error: error.kind === 'offline' ? 'Google Drive cannot be reached right now.' : error.message });
      }
      return say();
    }
    if (pathname === '/status.json') return answer(200, status());
    if (pathname === '/events') {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      response.write(`data: ${JSON.stringify(status())}\n\n`);
      listeners.add(response);
      return response.on('close', () => listeners.delete(response));
    }
    return answer(404, { error: 'not found' });
  };

  const timers = [setInterval(look, lookMs), setInterval(saveHome, HOME_MS)];

  return {
    engine,
    status,
    answer: respond,
    async start() {
      rmSync(working, { force: true });
      watch();
      look();
      await engine.start();
      if (settings.get('account') && !settings.get('root')) await choose();
    },
    async stop() {
      unwatch?.();
      timers.forEach(clearInterval);
      clearTimeout(saying);
      await engine.stop();
      store.close();
    },
  };
};

export const startService = () => {
  const service = createService({ root: '/workspace', home: homedir(), state: join(homedir(), '.local/state/thebird'), fetch: pageFetch, watchPage: pageWatch, working: '/run/thebird/drive-working' });
  service.start().catch((error) => log(error.stack));
  return service;
};

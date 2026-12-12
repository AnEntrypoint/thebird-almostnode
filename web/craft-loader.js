import init, { decompress } from './vendor/brotli/brotli_dec_wasm.js';
import { desktop } from './desktop-bridge.js';

export const CRAFT_CACHE = 'thebird-craft-v1';
const STATE_KEY = 'thebird.craft';
const LOG_LIMIT = 400;
const LIVE = 'craft-live/';
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', wasm: 'application/wasm', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', woff2: 'font/woff2', ttf: 'font/ttf' };

const pageBase = () => globalThis.document?.baseURI ?? 'http://127.0.0.1/';
const mimeOf = (path) => MIME[path.split('.').pop()] ?? 'application/octet-stream';

const sha256Hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

const brotliDecode = async (bytes) => {
  await init(new URL('web/vendor/brotli/brotli_dec_wasm_bg.wasm', pageBase()));
  return decompress(bytes);
};

export const liveUrl = (app, version, file = 'index.html') => new URL(LIVE + app + '/' + version + '/' + file, pageBase()).href;

export const createCraftLoader = ({
  fetchFn = (url, init) => fetch(url, init),
  openCache = () => caches.open(CRAFT_CACHE),
  storage = globalThis.localStorage,
  decode = brotliDecode,
  now = () => new Date().toISOString(),
  base = pageBase(),
} = {}) => {
  const at = (path) => new URL(path, base).href;
  const live = (app, version, file = 'index.html') => new URL(LIVE + app + '/' + version + '/' + file, base).href;
  let state = (() => {
    try {
      return JSON.parse(storage?.getItem(STATE_KEY)) ?? {};
    } catch {
      return {};
    }
  })();
  const runs = new Map();
  const listeners = new Set();
  const emit = () => {
    for (const fn of listeners) fn();
  };
  const run = (app) => {
    if (!runs.has(app)) runs.set(app, { phase: 'idle', steps: [], progress: null, error: null, latest: null, promise: null });
    return runs.get(app);
  };
  const entry = (app) => (state[app] ??= { active: null, pending: null, installed: [] });
  const save = () => storage?.setItem(STATE_KEY, JSON.stringify(state));
  const step = (app, name, detail = '') => {
    const r = run(app);
    r.steps.push({ at: now(), step: name, detail });
    if (r.steps.length > LOG_LIMIT) r.steps.shift();
    if (name === 'switch-offered' || name === 'failed') desktop.notify({ title: app + ' ' + name, body: detail, level: name === 'failed' ? 'error' : 'info' });
    emit();
  };

  const resolveLatest = async (app) => {
    step(app, 'resolve', 'reading the latest mirrored build of ' + app);
    const response = await fetchFn(at('craft/' + app + '/manifest.json'), { cache: 'no-cache' });
    if (!response.ok) throw new Error('no ' + app + ' build is mirrored on this site (HTTP ' + response.status + ')');
    const manifest = await response.json();
    run(app).latest = manifest.version;
    step(app, 'latest', manifest.version + ' (' + manifest.files.length + ' files)');
    return manifest;
  };

  const install = async (app, manifest) => {
    const cache = await openCache();
    const total = manifest.files.length;
    const r = run(app);
    for (let index = 0; index < total; index++) {
      const file = manifest.files[index];
      r.progress = { done: index, total, file: file.path };
      emit();
      const response = await fetchFn(at('craft/' + app + '/' + manifest.version + '/' + file.storedPath), { cache: 'no-cache' });
      if (!response.ok) throw new Error(file.path + ': HTTP ' + response.status);
      const stored = new Uint8Array(await response.arrayBuffer());
      step(app, 'download', (index + 1) + '/' + total + ' ' + file.path + ' (' + stored.length + ' bytes' + (file.stored === 'br' ? ', brotli' : '') + ')');
      const bytes = file.stored === 'br' ? await decode(stored) : stored;
      const digest = await sha256Hex(bytes);
      if (digest !== file.sha256) throw new Error(file.path + ': sha256 does not match the manifest');
      await cache.put(live(app, manifest.version, file.path), new Response(bytes, { headers: { 'content-type': mimeOf(file.path), 'content-length': String(bytes.length) } }));
      step(app, 'verify', file.path + ' sha256 ok');
    }
    r.progress = { done: total, total, file: null };
    step(app, 'cached', manifest.version + ': all ' + total + ' files stored and verified');
  };

  const forgetVersion = async (app, version) => {
    const cache = await openCache();
    const prefix = live(app, version, '');
    for (const request of await cache.keys()) {
      if (request.url.startsWith(prefix)) await cache.delete(request);
    }
    step(app, 'removed', 'old build ' + version + ' cleared from the cache');
  };

  const doLoad = async (app) => {
    const r = run(app);
    const s = entry(app);
    r.phase = 'loading';
    r.error = null;
    r.progress = null;
    emit();
    try {
      const manifest = await resolveLatest(app);
      if (s.installed.includes(manifest.version)) {
        step(app, 'cache-hit', manifest.version + ' is already cached; no download');
      } else {
        await install(app, manifest);
        s.installed = [...s.installed, manifest.version];
      }
      if (!s.active) {
        s.active = manifest.version;
        step(app, 'activate', manifest.version + ' is now the running build');
      } else if (s.active !== manifest.version) {
        s.pending = manifest.version;
        step(app, 'switch-offered', manifest.version + ' is ready; ' + s.active + ' keeps running until you switch');
      } else {
        s.pending = null;
      }
      save();
      r.phase = 'ready';
    } catch (error) {
      r.phase = 'failed';
      r.error = String(error.message ?? error);
      console.error('craft load failed', error?.stack ?? error);
      step(app, 'failed', r.error + ' (the running build is unchanged)');
    }
    r.progress = null;
    emit();
    return api.status(app);
  };

  const api = {
    apps: async () => (await (await fetchFn(at('craft/index.json'), { cache: 'no-cache' })).json()).apps,
    load(app) {
      const r = run(app);
      r.promise ??= doLoad(app).finally(() => {
        r.promise = null;
      });
      return r.promise;
    },
    async open(app) {
      const s = entry(app);
      if (!s.active) await api.load(app);
      const current = entry(app);
      if (!current.active) throw new Error(app + ' has no cached build: ' + (run(app).error ?? 'load it first'));
      const url = live(app, current.active);
      desktop.register('craft:' + app, { kind: 'craft', title: app, url, version: current.active });
      return { app, url, version: current.active, latest: run(app).latest, switchOffered: current.pending };
    },
    async switch(app) {
      const s = entry(app);
      if (!s.pending) throw new Error(app + ' has no newer build waiting to switch to');
      const old = s.active;
      s.active = s.pending;
      s.pending = null;
      s.installed = s.installed.filter((version) => version !== old);
      save();
      step(app, 'switch', old + ' → ' + s.active);
      await forgetVersion(app, old);
      emit();
      return api.status(app);
    },
    status(app) {
      const s = entry(app);
      const r = run(app);
      return { app, phase: r.phase, active: s.active, pending: s.pending, installed: s.installed, latest: r.latest, progress: r.progress, error: r.error, steps: r.steps.slice(-60) };
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    tool() {
      return {
        name: 'thebird_craft',
        description: 'Craft web apps (gridcraft, wordcraft, pdfcraft and ten more). action list shows every app with its running build and any build waiting to be switched to. load {app} fetches the latest mirrored build into the persistent cache, verifies every file and returns the steps it took. open {app} loads it if needed and returns the URL of the running build. switch {app} moves to the waiting build once it is fully cached. status {app} returns the steps of the last loads. native-tools {app} lists the tools of the app\'s own MCP server (<app>-cli mcp) when a native host serves this origin.',
        inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'status', 'load', 'open', 'switch', 'native-tools'] }, app: { type: 'string' } }, additionalProperties: false },
        idempotent: false,
        execute: async (input = {}) => {
          try {
            if (input.action === 'list') return JSON.stringify({ apps: await api.apps(), state: Object.keys(state).map((app) => api.status(app)) });
            if (input.action === 'status') return JSON.stringify(api.status(input.app));
            if (input.action === 'load') return JSON.stringify(await api.load(input.app));
            if (input.action === 'open') return JSON.stringify(await api.open(input.app));
            if (input.action === 'switch') return JSON.stringify(await api.switch(input.app));
            if (input.action === 'native-tools') {
              const response = await fetchFn(new URL('__thebird/craft/native/' + input.app + '/tools', pageBase()).href, { cache: 'no-store' });
              return JSON.stringify(response.ok ? await response.json() : { error: 'no native host answers at this origin for ' + input.app + ' (HTTP ' + response.status + ')' });
            }
            return JSON.stringify({ error: 'unknown action ' + input.action });
          } catch (error) {
            return JSON.stringify({ error: String(error.message ?? error) });
          }
        },
      };
    },
  };
  return api;
};

export const craftLoader = createCraftLoader();

const row = (doc, app, loader) => {
  const line = doc.createElement('div');
  line.dataset.craftApp = app;
  line.style.cssText = 'display:flex;gap:6px;align-items:center;padding:2px 0';
  const label = doc.createElement('span');
  label.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
  const button = (text, onClick) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  };
  const paint = () => {
    const s = loader.status(app);
    const progress = s.progress ? ' ' + s.progress.done + '/' + s.progress.total : '';
    label.textContent = app + ' · ' + (s.active ?? 'not loaded') + (s.pending ? ' · ' + s.pending + ' ready' : '') + ' · ' + s.phase + progress;
    switchButton.hidden = !s.pending;
  };
  const switchButton = button('switch', () => loader.switch(app).then(paint, paint));
  switchButton.hidden = true;
  line.append(label, button('load', () => loader.load(app).then(paint, paint)), button('open', () => loader.open(app).then((o) => { doc.getElementById('craft-view') && (doc.getElementById('craft-view').src = o.url); paint(); }, paint)), switchButton);
  return { line, paint };
};

export const renderCraftPanel = (doc, loader = craftLoader) => {
  const root = doc.createElement('div');
  root.className = 'thebird-craft';
  root.style.cssText = 'height:100%;overflow:auto;padding:6px 8px;box-sizing:border-box;background:#0b1118;color:#c9d7db;font:12px Menlo,Consolas,monospace';
  const list = doc.createElement('div');
  const log = doc.createElement('pre');
  log.style.cssText = 'margin:6px 0 0;white-space:pre-wrap;max-height:9rem;overflow:auto;color:#8eb5be';
  const view = doc.createElement('iframe');
  view.id = 'craft-view';
  view.style.cssText = 'display:none;width:100%;height:60%;border:0;background:#fff;margin-top:6px';
  const rows = new Map();
  const paintLog = () => {
    const lines = [];
    for (const app of rows.keys()) for (const s of loader.status(app).steps.slice(-8)) lines.push(app + ' ' + s.step + ': ' + s.detail);
    log.textContent = lines.slice(-40).join('\n');
    view.style.display = view.src ? 'block' : 'none';
  };
  loader.apps().then((apps) => {
    for (const app of Object.keys(apps)) {
      const { line, paint } = row(doc, app, loader);
      rows.set(app, paint);
      list.append(line);
      paint();
    }
    paintLog();
  }, (error) => {
    list.textContent = 'craft apps are not mirrored on this site: ' + error.message;
  });
  loader.subscribe(() => {
    for (const paint of rows.values()) paint();
    paintLog();
  });
  root.append(list, log, view);
  return root;
};
if (globalThis.window) globalThis.THEBIRD_CRAFT_LOADER = craftLoader;
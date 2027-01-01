import init, { decompress } from './vendor/brotli/brotli_dec_wasm.js';
import { desktop } from './desktop-bridge.js';
import { keepStorageOnce } from './page-care.js';
import { agentEvents } from './agent-events.js';

export const CRAFT_CACHE = 'thebird-craft-v1';
const STATE_KEY = 'thebird.craft';
const LOG_LIMIT = 400;
const LIVE = 'craft-live/';
const STALL_MS = 30000;
const STALL_RETRIES = 5;
const PAINT_MS = 250;
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', wasm: 'application/wasm', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', woff2: 'font/woff2', ttf: 'font/ttf' };

const NATIVE_ABSENT = new Set([404, 501, 503]);
const STEP_EVENTS = { 'switch-offered': 'newer-build', failed: 'failed' };

const pageBase = () => globalThis.document?.baseURI ?? 'http://127.0.0.1/';
const mimeOf = (path) => MIME[path.split('.').pop()] ?? 'application/octet-stream';

const sha256Hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

const brotliDecode = async (bytes) => {
  await init({ module_or_path: new URL('web/vendor/brotli/brotli_dec_wasm_bg.wasm', pageBase()) });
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
  stallMs = STALL_MS,
  events = agentEvents,
  keep = keepStorageOnce,
} = {}) => {
  const at = (path) => new URL(path, base).href;
  const live = (app, version, file = 'index.html') => new URL(LIVE + app + '/' + version + '/' + file, base).href;
  const recorded = () => {
    try {
      return JSON.parse(storage?.getItem(STATE_KEY)) ?? {};
    } catch {
      return {};
    }
  };
  const state = recorded();
  const runs = new Map();
  const listeners = new Set();
  const openers = new Set();
  const emit = () => {
    for (const fn of listeners) fn();
  };
  const run = (app) => {
    if (!runs.has(app)) runs.set(app, { phase: 'idle', steps: [], progress: null, error: null, latest: null, promise: null });
    return runs.get(app);
  };
  const entry = (app) => (state[app] ??= { active: null, pending: null, installed: [] });
  const refresh = (app) => {
    const saved = recorded()[app];
    if (saved) state[app] = saved;
  };
  const save = (app) => storage?.setItem(STATE_KEY, JSON.stringify({ ...recorded(), [app]: state[app] }));
  const heldUrls = async () => new Set((await (await openCache()).keys()).map((request) => request.url));
  const cached = async (app, version) => Boolean(version) && (await (await openCache()).match(live(app, version))) !== undefined;
  const step = (app, name, detail = '') => {
    const r = run(app);
    r.steps.push({ at: now(), step: name, detail });
    if (r.steps.length > LOG_LIMIT) r.steps.shift();
    if (name === 'switch-offered' || name === 'failed') desktop.notify({ title: app + ' ' + name, body: detail, level: name === 'failed' ? 'error' : 'info' });
    if (Object.hasOwn(STEP_EVENTS, name)) events.emit('craft', STEP_EVENTS[name], app, { version: run(app).latest, detail });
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

  const joined = (parts, length) => {
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.length;
    }
    return bytes;
  };

  const download = async (app, url, file) => {
    const r = run(app);
    let parts = [];
    let received = 0;
    const size = file.storedSize ?? (file.stored === 'br' ? null : file.size ?? null);
    let resumable = true;
    let stalls = 0;
    let painted = 0;
    for (;;) {
      const controller = new AbortController();
      let timer = null;
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(new Error('no bytes for ' + stallMs / 1000 + ' s')), stallMs);
      };
      const before = received;
      const aborted = new Promise((_, fail) => controller.signal.addEventListener('abort', () => fail(controller.signal.reason)));
      aborted.catch(() => {});
      arm();
      try {
        if (!resumable) {
          parts = [];
          received = 0;
        }
        const response = await Promise.race([fetchFn(url, { cache: 'no-cache', signal: controller.signal, headers: received ? { range: 'bytes=' + received + '-' } : {} }), aborted]);
        if (response.status === 416) {
          resumable = false;
          throw new Error('the host refused the range (HTTP 416), restarting the file');
        }
        if (!response.ok) throw Object.assign(new Error(file.path + ': HTTP ' + response.status), { final: response.status < 500 });
        if (received && response.status !== 206) {
          parts = [];
          received = 0;
        }
        if (response.headers.get('content-encoding')) resumable = false;
        if (!response.body) {
          const whole = new Uint8Array(await response.arrayBuffer());
          parts.push(whole);
          received += whole.length;
        } else {
          const reader = response.body.getReader();
          for (;;) {
            const { done, value } = await Promise.race([reader.read(), aborted]);
            if (done) break;
            parts.push(value);
            received += value.length;
            arm();
            r.progress.bytes = received;
            r.progress.size = size;
            if (Date.now() - painted > PAINT_MS) {
              painted = Date.now();
              emit();
            }
          }
        }
        clearTimeout(timer);
        if (size !== null && received < size) throw new Error('connection closed at ' + received + ' of ' + size + ' bytes');
        return joined(parts, received);
      } catch (error) {
        clearTimeout(timer);
        const reason = String((controller.signal.aborted ? controller.signal.reason?.message : null) ?? error.message ?? error);
        controller.abort();
        if (error.final) throw error;
        stalls = received > before ? 1 : stalls + 1;
        if (stalls > STALL_RETRIES) throw new Error(file.path + ': ' + reason + ', ' + STALL_RETRIES + ' retries made no progress at ' + received + (size ? ' of ' + size : '') + ' bytes');
        step(app, 'retry', file.path + ': ' + reason + ' at ' + received + (size ? '/' + size : '') + ' bytes; ' + (resumable ? 'resuming with Range' : 'the host sends it encoded, so it starts again'));
      }
    }
  };

  const install = async (app, manifest, files) => {
    const cache = await openCache();
    const total = files.length;
    const r = run(app);
    for (let index = 0; index < total; index++) {
      const file = files[index];
      r.progress = { done: index, total, file: file.path, bytes: 0, size: null };
      emit();
      const stored = await download(app, at('craft/' + app + '/' + manifest.version + '/' + file.storedPath), file);
      step(app, 'download', (index + 1) + '/' + total + ' ' + file.path + ' (' + stored.length + ' bytes' + (file.stored === 'br' ? ', brotli' : '') + ')');
      const bytes = file.stored === 'br' ? await decode(stored) : stored;
      const digest = await sha256Hex(bytes);
      if (digest !== file.sha256) throw new Error(file.path + ': sha256 does not match the manifest');
      await cache.put(live(app, manifest.version, file.path), new Response(bytes, { headers: { 'content-type': mimeOf(file.path), 'content-length': String(bytes.length) } }));
      step(app, 'verify', file.path + ' sha256 ok');
    }
    r.progress = { done: total, total, file: null };
    step(app, 'cached', manifest.version + ': all ' + manifest.files.length + ' files stored and verified');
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
    r.phase = 'loading';
    r.error = null;
    r.progress = null;
    emit();
    try {
      const manifest = await resolveLatest(app);
      const before = await heldUrls();
      const wanted = entry(app).installed.includes(manifest.version) ? manifest.files.filter((file) => !before.has(live(app, manifest.version, file.path))) : manifest.files;
      if (wanted.length) {
        await install(app, manifest, wanted);
        keep();
      } else {
        step(app, 'cache-hit', manifest.version + ' is already cached; no download');
      }
      const held = await heldUrls();
      const kept = (version) => Boolean(version) && held.has(live(app, version));
      refresh(app);
      const s = entry(app);
      s.installed = [...new Set([...s.installed.filter(kept), manifest.version])];
      if (!kept(s.active)) {
        s.active = manifest.version;
        s.pending = null;
        step(app, 'activate', manifest.version + ' is now the running build');
      } else if (s.active !== manifest.version) {
        s.pending = manifest.version;
        step(app, 'switch-offered', manifest.version + ' is ready; ' + s.active + ' keeps running until you switch');
      } else {
        s.pending = null;
      }
      save(app);
      r.phase = 'ready';
      events.emit('craft', 'loaded', app, { version: entry(app).active });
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
    apps: async () => {
      const response = await fetchFn(at('craft/index.json'), { cache: 'no-cache' }).catch((error) => {
        throw new Error('craft apps are not mirrored on this site (craft/index.json: ' + (error.message ?? error) + ')');
      });
      if (!response.ok) throw new Error('craft apps are not mirrored on this site (craft/index.json answered HTTP ' + response.status + ')');
      return (await response.json()).apps;
    },
    load(app) {
      const r = run(app);
      r.promise ??= doLoad(app).finally(() => {
        r.promise = null;
      });
      return r.promise;
    },
    async started(app) {
      refresh(app);
      if (run(app).phase !== 'failed' && !(await cached(app, entry(app).active))) api.load(app).catch(() => {});
      return api.status(app);
    },
    async settled(app, ms) {
      const pending = run(app).promise;
      let timer = null;
      if (pending) await Promise.race([pending.catch(() => {}), new Promise((done) => (timer = setTimeout(done, ms)))]);
      clearTimeout(timer);
      return api.status(app);
    },
    async open(app) {
      refresh(app);
      if (!(await cached(app, entry(app).active))) await api.load(app);
      const current = entry(app);
      if (!(await cached(app, current.active))) throw new Error(app + ' has no cached build: ' + (run(app).error ?? 'load it first'));
      const url = live(app, current.active);
      desktop.register('craft:' + app, { kind: 'craft', title: app, url, version: current.active });
      for (const fn of openers) fn(app);
      return { app, url, version: current.active, latest: run(app).latest, switchOffered: current.pending };
    },
    async switch(app) {
      refresh(app);
      if (entry(app).pending && !(await cached(app, entry(app).pending))) await api.load(app);
      const s = entry(app);
      if (!s.pending) throw new Error(app + ' has no newer build waiting to switch to');
      const old = s.active;
      s.active = s.pending;
      s.pending = null;
      s.installed = s.installed.filter((version) => version !== old);
      save(app);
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
    onOpen(fn) {
      openers.add(fn);
      return () => openers.delete(fn);
    },
    tool(control = null) {
      const CONTROL = ['commands', 'execute', 'inspect', 'render'];
      return {
        name: 'thebird_craft',
        description: 'Craft web apps (gridcraft, wordcraft, pdfcraft and ten more), and driving them. When this page runs inside the web desktop, open and wait use the app\'s own desktop window, the one the user sees, and several apps can be open there at once. list shows every app with its running build and any build waiting to be switched to. open {app} never waits for a download: it starts loading the app if needed and answers at once with the load phase and byte progress, and once the build is cached it runs the app in the craft panel. wait {app, seconds} waits up to seconds (default 30) for the load and for the app to start, then answers with the state; call it again while phase is loading. Once open and ready: commands {app, filter, offset, limit, brief} lists the app\'s command ids, or with a filter their id, label, parameters and enabled state, one page at a time (at most 20 matches with detail and 100 as ids or with brief: true, which gives id and label only): the answer carries total, count and next, the offset to pass for the following page, or null on the last (filter by a word such as file, text or cell); execute {app, id, params} runs one command; inspect {app, ui} reads the document (or the UI tree with ui true); render {app, path} writes a PNG of the window to /workspace (the app paints only while its craft panel is on screen with a real size and focused: render shows and focuses the panel, waits for its layout and fails within seconds, naming the frame size, when the panel cannot be laid out; it repaints and asks once more before it gives up). A file the app saves or exports (file.save, file.saveAs, file.exportCsv, file.exportPdf) is written to the /workspace path given in params.path and the answer lists savedTo with each path and its size read back from the file system: whether the app hands it to the page as a download, saves it through the browser file picker or answers with base64 (file.saveBytes), and when the app answers that it has no file system, the command is run again without path and then, for .xlsx .csv .tsv .json .html paths, through file.saveBytes {format}. A save that produced no file is an error naming what was tried, never an empty result. The craft panel holds one app at a time: open {other app} closes the current one (the answer says replaced), commands for the closed app fail at once and say so, and open {app} again brings it back; open also reloads an app whose command channel stopped answering or whose frame crashed, in a fresh frame that is heavier each time recovery fails again (a clone, then a new element with a retry URL, then a new element in its own slot; each one first loses the old frame\'s GL and GPU contexts and blanks it), and every swap to another app uses a fresh frame; wait recreates a frame whose app stays silent after its API appeared. A failure that names a silent or crashed app ends with the frame\'s own console lines (panics, uncaught errors, lost contexts), and wait answers them as frameConsole while not ready. commands, execute, inspect and render run one at a time. wait only reports control ready after the app answered a command round trip, answered a no-op engine.execute (a harmless unknown command; an app can list commands while its update loop is not running and every execute would hang) and painted a frame; otherwise it answers ready: false with answered, executeAnswered and painted saying which step failed, the frame field (the live frame element\'s size, how much of it the craft panel shows, the app\'s own viewport and canvas) and frameConsole. execute runs the same short no-op first and fails within seconds, naming the frame, instead of hanging for the app\'s own 30 s. The frame is taller than a small panel (at least 520 px, scrolled inside it): while an operation runs and the panel shows less than 60% of the frame, it is scrolled to the panel\'s top-left and scaled down with a CSS transform to fit, so the app keeps its full viewport and is entirely on screen, and the scale is removed afterwards. commands, execute, inspect and render against an app that does not answer fail within seconds with an error that says what to do. file.open {path} with a /workspace path reads that file into the app. wordcraft: execute file.new, then text.insert {text, paragraphs: true}, then file.saveAs {path: \'/workspace/name.docx\'}, then file.open {path: \'/workspace/name.docx\'} and inspect to read it back. load {app} fetches the build and waits; switch {app} moves to a waiting newer build; status {app} returns the load steps; native-tools {app} lists the app\'s own MCP tools, only when a thebird node host with the app\'s CLI serves this origin (a static site answers 404 or 503, which is expected and not a fault of the app).',
        inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'status', 'load', 'open', 'wait', 'switch', 'native-tools', ...CONTROL] }, app: { type: 'string' }, seconds: { type: 'number', minimum: 1, maximum: 600 }, id: { type: 'string' }, params: { type: 'object' }, filter: { type: 'string' }, ui: { type: 'boolean' }, path: { type: 'string' }, offset: { type: 'integer', minimum: 0 }, limit: { type: 'integer', minimum: 1 }, brief: { type: 'boolean' } }, additionalProperties: false },
        idempotent: false,
        execute: async (input = {}) => {
          try {
            const brief = (app) => {
              const s = api.status(app);
              return { app, phase: s.phase, active: s.active, latest: s.latest, progress: s.progress, error: s.error, recent: s.steps.slice(-3).map((x) => x.step + ': ' + x.detail) };
            };
            if (input.action === 'list') return JSON.stringify({ apps: await api.apps(), state: Object.keys(state).map((app) => api.status(app)) });
            if (input.action === 'status') return JSON.stringify(api.status(input.app));
            if (input.action === 'load') return JSON.stringify(await api.load(input.app));
            if (input.action === 'open') {
              await api.started(input.app);
              const there = await cached(input.app, entry(input.app).active);
              const answer = there && control ? { ...brief(input.app), control: await control.mount(input.app, live(input.app, entry(input.app).active), { recover: true }) } : brief(input.app);
              return JSON.stringify({ ...answer, next: there ? 'call wait until control is ready, then commands or execute' : 'loading in the background; call wait {app} to follow it, or carry on' });
            }
            if (input.action === 'wait') {
              const ms = (input.seconds ?? 30) * 1000;
              const startedAt = Date.now();
              await api.started(input.app);
              await api.settled(input.app, ms);
              if (!control || !(await cached(input.app, entry(input.app).active))) return JSON.stringify(brief(input.app));
              await control.mount(input.app, live(input.app, entry(input.app).active));
              return JSON.stringify({ ...brief(input.app), control: await control.ready(input.app, Math.max(0, ms - (Date.now() - startedAt))) });
            }
            if (CONTROL.includes(input.action)) {
              if (!control) return JSON.stringify({ error: 'app control needs the thebird page' });
              if (input.app && !entry(input.app).active && run(input.app).phase === 'failed') return JSON.stringify({ error: input.app + ' is not running and its last load failed: ' + run(input.app).error });
              return JSON.stringify(await control[input.action](input));
            }
            if (input.action === 'switch') return JSON.stringify(await api.switch(input.app));
            if (input.action === 'native-tools') {
              const response = await fetchFn(new URL('__thebird/craft/native/' + input.app + '/tools', pageBase()).href, { cache: 'no-store' });
              return JSON.stringify(response.ok ? await response.json() : { error: NATIVE_ABSENT.has(response.status) ? 'native-tools is not available here: this page is not served by a thebird node host with ' + input.app + '-cli installed (HTTP ' + response.status + '). That is expected on a static site such as Pages. The app is still driven in the page with commands, execute, inspect and render.' : 'the native host for ' + input.app + ' answered HTTP ' + response.status });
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
    const mb = (n) => (n / 1048576).toFixed(1);
    const bytes = s.progress?.bytes ? ' ' + mb(s.progress.bytes) + (s.progress.size ? '/' + mb(s.progress.size) : '') + ' MB' : '';
    const progress = s.progress ? ' ' + s.progress.done + '/' + s.progress.total + bytes : '';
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
  view.style.cssText = 'display:none;width:100%;height:max(60%, 520px);border:0;background:#fff;margin-top:6px';
  const rows = new Map();
  const paintLog = () => {
    const lines = [];
    for (const app of rows.keys()) for (const s of loader.status(app).steps.slice(-8)) lines.push(app + ' ' + s.step + ': ' + s.detail);
    log.textContent = lines.slice(-40).join('\n');
    const frame = root.querySelector('#craft-view');
    if (frame) frame.style.display = frame.getAttribute('src') ? 'block' : 'none';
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
    list.textContent = error.message;
  });
  loader.subscribe(() => {
    for (const paint of rows.values()) paint();
    paintLog();
  });
  root.append(list, log, view);
  return root;
};
if (globalThis.window) globalThis.THEBIRD_CRAFT_LOADER = craftLoader;

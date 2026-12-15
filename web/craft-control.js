const CHANNEL = { commands: 'ui.commands', execute: 'ui.command', docInspect: 'ui.state', uiInspect: 'ui.inspect', screenshot: 'ui.screenshot' };
const CALLABLE = ['request', 'execute', 'commands', 'command'];
const OPENS_FILE = /^file\.(open|newFromTemplate)$/;
const SAVES_FILE = /^file\.(save|export)/;
const NO_FILE_SYSTEM = /no file system/i;
const PAGE_SIZE = { detail: 20, brief: 100 };
const OUTPUT_LIMIT = 24000;
const POLL_MS = 250;
const GATE_POLL_MS = 100;
const WAKE_MS = 150;
const PROBE_MS = 2000;
const STARTUP_MS = 30000;
const SETTLE_MS = 6000;
const LAYOUT_MS = 2000;
const LAYOUT_POLL_MS = 40;
const PAINT_MS = 1500;
const RENDER_MS = 8000;
const STALL_MS = 15000;
const TEARDOWN_MS = 150;
const TEARDOWN_STEPS = [1, 3, 10];
const WATCH_MS = 20000;
const WATCH_POLL_MS = 20;
const LOG_LINES = 60;
const LOG_TAIL = 5;
const PANIC = /RuntimeError|unreachable|panicked|already (?:mutably )?borrowed|out of memory|memory access out of bounds|device (?:is )?lost/i;
const GPU_CONTEXT = /^(?:webgl2?|experimental-webgl|webgpu)$/;
const NUDGE_MS = 60;
const MIN_SIDE = 16;
const CAPTURE_MS = 1000;
const CAPTURE_POLL_MS = 25;
const BYTE_FORMATS = new Set(['xlsx', 'csv', 'tsv', 'json', 'html']);
const FORMAT_OF_COMMAND = { 'file.exportCsv': 'csv', 'file.exportHtml': 'html' };
const PANEL_APP = /craft-live\/([^/]+)\//;
const TIMED_OUT = Symbol('timed out');
const SERIAL = ['commands', 'execute', 'inspect', 'render'];

const base64Of = (bytes) => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
};
const plain = (value) => JSON.parse(JSON.stringify(value ?? null));
const clipped = (value) => {
  const text = JSON.stringify(value);
  return text.length <= OUTPUT_LIMIT ? value : { truncated: true, bytes: text.length, head: text.slice(0, OUTPUT_LIMIT) };
};
const baseName = (path) => String(path).split('/').pop();
const inWorkspace = (path, name) => (String(path ?? '').startsWith('/') ? path : '/workspace/' + (path || name));
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const bytesOfBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
const extensionOf = (path) => (/\.([A-Za-z0-9]+)$/.exec(String(path ?? ''))?.[1] ?? '').toLowerCase();

const argText = (value) => {
  if (typeof value === 'string') return value;
  if (value?.stack) return String(value.stack);
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
};
const bare = (src) => String(src ?? '').replace(/&retry=\d+$/, '');

const ticked = (win, ms) => new Promise((done) => {
  if (typeof win?.requestAnimationFrame !== 'function') return done(true);
  const timer = setTimeout(() => done(false), ms);
  win.requestAnimationFrame(() => {
    clearTimeout(timer);
    done(true);
  });
});

export const createCraftControl = ({ doc = globalThis.document, fsOp = null, show = () => {}, probeMs = PROBE_MS, captureMs = CAPTURE_MS, startupMs = STARTUP_MS, settleMs = SETTLE_MS, layoutMs = LAYOUT_MS, paintMs = PAINT_MS, renderMs = RENDER_MS, stallMs = STALL_MS, teardownMs = TEARDOWN_MS } = {}) => {
  let fallback = null;
  const born = new WeakMap();
  const seen = new WeakMap();
  const ring = [];
  const hooked = new WeakMap();
  let strikes = 0;
  let frames = 0;
  let recreating = null;
  let lane = { tail: Promise.resolve() };
  const record = (tag, level, text) => {
    ring.push({ tag, level, text: String(text).replace(/\s+/g, ' ').slice(0, 300) });
    if (ring.length > LOG_LINES) ring.shift();
  };
  const frameLines = () => {
    const errors = ring.filter((line) => line.level === 'error');
    return (errors.length ? errors : ring).slice(-LOG_TAIL).map((line) => line.tag + ' ' + line.level + ': ' + line.text);
  };
  const tail = () => {
    const lines = frameLines();
    return lines.length ? ' Frame console: ' + lines.join(' | ') + '.' : ' The frame wrote nothing to its console.';
  };
  const windowOf = (frame) => {
    try {
      return frame?.contentWindow ?? null;
    } catch {
      return null;
    }
  };
  const panicOf = (frame) => hooked.get(windowOf(frame)?.document)?.panic ?? null;
  const hook = (frame, app) => {
    const win = windowOf(frame);
    const document = win?.document;
    if (!document || hooked.has(document) || win.location?.href === 'about:blank') return;
    const state = { panic: null, contexts: [], devices: [], tag: '#' + ++frames + (app ? ' ' + app : '') };
    hooked.set(document, state);
    const note = (level, text) => {
      if (PANIC.test(text) && level === 'error') state.panic ??= text.slice(0, 300);
      record(state.tag, level, text);
    };
    try {
      for (const level of ['error', 'warn']) {
        const original = win.console?.[level];
        if (typeof original === 'function') {
          win.console[level] = function logged(...args) {
            note(level, args.map(argText).join(' '));
            return original.apply(this, args);
          };
        }
      }
    } catch {}
    const on = (type, fn) => {
      try {
        win.addEventListener?.(type, fn, true);
      } catch {}
    };
    on('error', (event) => note('error', event.message ? 'uncaught ' + event.message : 'failed to load ' + (event.target?.src ?? event.target?.href ?? 'a resource')));
    on('unhandledrejection', (event) => note('error', 'unhandled rejection ' + argText(event.reason)));
    on('webglcontextlost', () => note('error', 'the WebGL context was lost'));
    on('webglcontextcreationerror', (event) => note('error', 'WebGL context creation failed: ' + (event.statusMessage ?? 'no reason given')));
    try {
      const canvas = win.HTMLCanvasElement?.prototype;
      const getContext = canvas?.getContext;
      if (typeof getContext === 'function') {
        canvas.getContext = function tracked(type, ...rest) {
          const context = getContext.call(this, type, ...rest);
          if (GPU_CONTEXT.test(type)) {
            if (context) state.contexts.push({ type, context });
            else note('warn', 'getContext(' + type + ') returned null');
          }
          return context;
        };
      }
      const adapter = win.GPUAdapter?.prototype;
      const requestDevice = adapter?.requestDevice;
      if (typeof requestDevice === 'function') {
        adapter.requestDevice = function tracked(...args) {
          return requestDevice.apply(this, args).then((device) => {
            state.devices.push(device);
            device.lost?.then((info) => note('error', 'GPU device lost: ' + info?.reason + ' ' + (info?.message ?? '')));
            return device;
          });
        };
      }
      const gpu = win.GPU?.prototype;
      const requestAdapter = gpu?.requestAdapter;
      if (typeof requestAdapter === 'function') {
        gpu.requestAdapter = function tracked(...args) {
          return requestAdapter.apply(this, args).then((found) => {
            if (!found) note('warn', 'navigator.gpu.requestAdapter returned null');
            return found;
          });
        };
      }
    } catch {}
  };
  const watch = (frame, app) => {
    const until = Date.now() + WATCH_MS;
    const step = () => {
      hook(frame, app);
      if (frame.isConnected !== false && Date.now() < until && !hooked.has(windowOf(frame)?.document)) setTimeout(step, WATCH_POLL_MS)?.unref?.();
    };
    frame.addEventListener?.('load', () => hook(frame, app));
    step();
  };
  const release = (frame) => {
    const win = windowOf(frame);
    const state = hooked.get(win?.document);
    for (const { type, context } of state?.contexts ?? []) {
      try {
        if (type === 'webgpu') context.unconfigure?.();
        else context.getExtension?.('WEBGL_lose_context')?.loseContext();
      } catch {}
    }
    for (const device of state?.devices ?? []) {
      try {
        device.destroy?.();
      } catch {}
    }
    try {
      for (const canvas of win?.document?.querySelectorAll?.('canvas') ?? []) {
        canvas.width = 0;
        canvas.height = 0;
      }
    } catch {}
    try {
      win?.location?.replace?.('about:blank');
    } catch {}
  };
  const exclusive = (run) => {
    const mine = lane;
    const result = mine.tail.then(run);
    mine.tail = result.catch(() => {});
    return result;
  };
  const view = () => doc?.getElementById('craft-view') ?? (fallback ??= Object.assign(doc.body.appendChild(doc.createElement('iframe')), { id: 'craft-control-frame', style: 'position:fixed;left:-10000px;top:0;width:1000px;height:720px;border:0' }));
  const appWindow = () => view()?.contentWindow ?? null;
  const shownApp = () => PANEL_APP.exec(view()?.getAttribute?.('src') ?? '')?.[1] ?? null;
  const bornAt = (frame) => {
    if (!born.has(frame)) born.set(frame, Date.now());
    return born.get(frame);
  };
  const spawn = (frame, level) => {
    if (level === 0 || typeof doc?.createElement !== 'function') {
      const next = frame.cloneNode(false);
      next.removeAttribute('src');
      return next;
    }
    const next = doc.createElement('iframe');
    for (const { name, value } of Array.from(frame.attributes ?? [])) if (name !== 'src') next.setAttribute(name, value);
    return next;
  };
  const rebuild = async (frame, src, app) => {
    const level = Math.min(strikes, TEARDOWN_STEPS.length - 1);
    strikes++;
    release(frame);
    await pause(teardownMs * TEARDOWN_STEPS[level]);
    const next = spawn(frame, level);
    const slot = frame.parentElement?.getAttribute?.('data-thebird-craft-slot') ? frame.parentElement : frame;
    if (level >= 2 && typeof doc?.createElement === 'function') {
      const wrapper = doc.createElement('div');
      wrapper.setAttribute('data-thebird-craft-slot', '1');
      wrapper.style.display = 'contents';
      wrapper.append(next);
      slot.replaceWith(wrapper);
    } else slot.replaceWith(next);
    if (fallback === frame) fallback = next;
    next.setAttribute('src', level > 0 ? src + '&retry=' + level : src);
    born.set(next, Date.now());
    lane = { tail: Promise.resolve() };
    watch(next, app);
    return next;
  };
  const fresh = (frame, src, app) => {
    const running = rebuild(frame, src, app);
    recreating = running.catch(() => {});
    return running;
  };
  const target = (app) => {
    const shown = shownApp();
    if (shown && shown !== app) return null;
    try {
      const win = appWindow();
      const candidate = win?.[app];
      const callable = CALLABLE.some((name) => typeof candidate?.[name] === 'function');
      if (callable && !seen.has(win)) seen.set(win, Date.now());
      return callable ? candidate : null;
    } catch {
      return null;
    }
  };
  const layout = (frame) => {
    const rect = frame?.getBoundingClientRect?.();
    if (!rect) return { ok: true, width: null, height: null, display: null };
    const css = frame.ownerDocument?.defaultView?.getComputedStyle?.(frame);
    const rendered = frame.isConnected !== false && css?.display !== 'none' && css?.visibility !== 'hidden' && (frame.checkVisibility?.({ visibilityProperty: true }) ?? true);
    return { ok: rendered && rect.width >= MIN_SIDE && rect.height >= MIN_SIDE, width: Math.round(rect.width), height: Math.round(rect.height), display: css?.display ?? null, rendered };
  };
  const describe = (state) => (state.width === null ? 'no layout information' : state.width + '×' + state.height + ' px' + (state.rendered === false ? ', not rendered (display none, visibility hidden or detached)' : ''));
  const present = async (app, ms = layoutMs) => {
    const frame = view();
    if (frame?.style) frame.style.display = 'block';
    try {
      show(app);
    } catch {}
    frame?.focus?.();
    const until = Date.now() + ms;
    for (let next = Date.now() + 500; !layout(frame).ok && Date.now() < until; ) {
      await pause(LAYOUT_POLL_MS);
      if (Date.now() >= next) {
        next = Date.now() + 500;
        try {
          show(app);
        } catch {}
      }
    }
    return layout(frame);
  };
  const nudge = async (win) => {
    const frame = view();
    const resize = () => {
      try {
        win.dispatchEvent(new win.Event('resize'));
      } catch {}
    };
    resize();
    const rect = frame?.getBoundingClientRect?.();
    if (frame?.style && rect?.width > MIN_SIDE) {
      const width = frame.style.width;
      frame.style.width = rect.width - 1 + 'px';
      await pause(NUDGE_MS);
      frame.style.width = width;
    }
    resize();
  };
  const painted = (win, ms) => ticked(win, ms);
  const repaint = async (app, win) => {
    await present(app);
    await nudge(win);
    return painted(win, paintMs);
  };
  const instrument = (win) => {
    if (win.__thebirdSaves) return win.__thebirdSaves;
    const saves = [];
    const blobs = new Map();
    const create = win.URL.createObjectURL.bind(win.URL);
    win.URL.createObjectURL = (object) => {
      const url = create(object);
      blobs.set(url, object);
      return url;
    };
    const click = win.HTMLAnchorElement.prototype.click;
    win.HTMLAnchorElement.prototype.click = function captured() {
      if (this.download && blobs.has(this.href)) return void saves.push({ name: this.download, blob: blobs.get(this.href) });
      return click.call(this);
    };
    win.showSaveFilePicker = async (options = {}) => {
      const name = win.__thebirdSaveName || options.suggestedName || 'Untitled';
      return {
        kind: 'file',
        name,
        queryPermission: async () => 'granted',
        requestPermission: async () => 'granted',
        createWritable: async () => {
          const chunks = [];
          return {
            write: async (chunk) => void chunks.push(chunk?.type === 'write' ? chunk.data : chunk),
            seek: async () => {},
            truncate: async () => {},
            close: async () => void saves.push({ name, blob: new win.Blob(chunks) }),
            abort: async () => {},
          };
        },
      };
    };
    win.__thebirdSaves = saves;
    return saves;
  };
  const answered = (app) => target(app) !== null && appWindow()?.__thebirdAnswered === app;
  const wake = (win) => {
    const canvas = win?.document?.querySelector('canvas');
    if (!canvas) return;
    const box = canvas.getBoundingClientRect();
    const at = { clientX: box.left + box.width / 2 + Math.random() * 4, clientY: box.top + box.height / 2 + Math.random() * 4, bubbles: true, pointerType: 'mouse' };
    canvas.dispatchEvent(new win.PointerEvent('pointermove', at));
    canvas.dispatchEvent(new win.MouseEvent('mousemove', at));
  };
  const notRunning = (app) => {
    const shown = shownApp();
    const replaced = shown && shown !== app ? ' The craft panel holds one app at a time and now shows ' + shown + ', which replaced ' + app + ' when it was opened: call thebird_craft open ' + app + ' to bring it back (that closes ' + shown + '), then wait.' : '';
    const frame = view();
    const age = frame?.getAttribute?.('src') && !replaced ? Date.now() - bornAt(frame) : 0;
    const stuck = age > startupMs ? ' The frame was loaded ' + Math.round(age / 1000) + ' s ago and the app never started: call open again, which reloads it in a fresh frame.' : '';
    return new Error(app + ' is not running in the craft panel yet: call thebird_craft open, then wait.' + replaced + stuck + (frame?.getAttribute?.('src') ? tail() : ''));
  };
  const dispatch = async (app, method, args, limit = 0) => {
    const api = target(app);
    if (!api) throw notRunning(app);
    const win = appWindow();
    instrument(win);
    const waking = setInterval(() => {
      if (appWindow() === win) wake(win);
      else clearInterval(waking);
    }, WAKE_MS);
    let timer = null;
    try {
      const channel = typeof api.request === 'function' && CHANNEL[method] ? () => api.request(CHANNEL[method], method === 'execute' ? { id: args[0], params: args[1] ?? {} } : {}) : null;
      const run = async () => {
        if (typeof api[method] === 'function') {
          try {
            return plain(await api[method](...args));
          } catch (error) {
            if (!channel) throw error;
            return plain(await channel().catch(() => Promise.reject(error)));
          }
        }
        if (channel) return plain(await channel());
        if (method === 'execute' && typeof api.command === 'function') {
          const text = await api.command(args[0], JSON.stringify(args[1] ?? {}));
          try {
            return JSON.parse(text);
          } catch {
            return text;
          }
        }
        throw new Error(app + ' publishes no ' + method + ' in this build');
      };
      if (!limit) return await run();
      const expiry = new Promise((_, reject) => (timer = setTimeout(() => reject(TIMED_OUT), limit)));
      return await Promise.race([run(), expiry]);
    } finally {
      clearTimeout(timer);
      clearInterval(waking);
    }
  };
  const probe = async (app, limit = probeMs) => {
    if (!target(app)) return false;
    const win = appWindow();
    if (win.__thebirdAnswered === app) return true;
    try {
      await dispatch(app, 'commands', [], limit);
    } catch (error) {
      if (error === TIMED_OUT) return false;
    }
    win.__thebirdAnswered = app;
    strikes = 0;
    instrument(win);
    return true;
  };
  const stalled = (app) => {
    const frame = view();
    if (!frame?.getAttribute?.('src')) return false;
    if (panicOf(frame)) return true;
    return target(app) ? Date.now() - (seen.get(appWindow()) ?? Date.now()) > stallMs : Date.now() - bornAt(frame) > startupMs;
  };
  const silent = (app, win, frame) => {
    const state = layout(frame);
    const panic = panicOf(frame);
    return new Error(app + ' is loaded in the craft panel but its command channel does not answer (no reply within ' + probeMs / 1000 + ' s, repeatedly, ' + Math.round((Date.now() - (seen.get(win) ?? Date.now())) / 1000) + ' s after its API appeared; the frame is ' + describe(state) + (panic ? '; the app crashed: ' + panic : '') + ')' + tail() + ' It paints and answers only while its craft panel is on screen with a real size: call thebird_layout show panel:craft, then thebird_craft wait {app}; if it still does not answer, call thebird_craft open {app} again, which reloads it in a fresh frame.');
  };
  const gate = async (app) => {
    if (!target(app)) throw notRunning(app);
    if (!(await probe(app))) {
      const frame = view();
      const win = appWindow();
      await present(app);
      await nudge(win);
      const until = Math.max(Date.now() + probeMs, (seen.get(win) ?? 0) + settleMs);
      while (!(await probe(app))) {
        if (Date.now() >= until || appWindow() !== win || panicOf(frame)) throw silent(app, win, frame);
        await pause(GATE_POLL_MS);
      }
    }
    return appWindow();
  };
  const call = async (app, method, ...args) => {
    await gate(app);
    return dispatch(app, method, args);
  };
  const needFs = () => {
    if (typeof fsOp !== 'function') throw new Error('file access is not available on this page');
    return fsOp;
  };

  const api = {
    async mount(app, url, { recover = false } = {}) {
      await recreating;
      const wanted = url + '?control';
      try {
        show(app);
      } catch {}
      let frame = view();
      const previous = shownApp();
      const current = frame.getAttribute('src') === null ? null : bare(frame.getAttribute('src'));
      let reloaded = false;
      let recreated = false;
      if (current !== wanted) {
        if (current) {
          frame = await fresh(frame, wanted, app);
          recreated = true;
        } else {
          frame.setAttribute('src', wanted);
          born.set(frame, Date.now());
          watch(frame, app);
        }
      } else if (recover && (panicOf(frame) || (target(app) ? !(await probe(app)) : Date.now() - bornAt(frame) > startupMs))) {
        frame = await fresh(frame, wanted, app);
        reloaded = true;
        recreated = true;
      }
      frame.style.display = 'block';
      if (recreated) {
        try {
          show(app);
        } catch {}
        frame.focus?.();
      }
      frame.scrollIntoView?.({ block: 'nearest' });
      return { url: wanted, ready: answered(app), ...(previous && previous !== app ? { replaced: previous } : {}), ...(reloaded ? { reloaded } : {}), ...(recreated ? { recreated } : {}) };
    },
    async ready(app, ms) {
      const until = Date.now() + ms;
      let ready = await probe(app);
      if (!ready && target(app)) await present(app, Math.min(layoutMs, ms));
      let revived = 0;
      while (!ready && Date.now() < until) {
        await pause(POLL_MS);
        ready = await probe(app);
        if (!ready && revived < TEARDOWN_STEPS.length && stalled(app)) {
          revived++;
          const frame = view();
          await fresh(frame, bare(frame.getAttribute('src')), app);
          await present(app, Math.min(layoutMs, Math.max(0, until - Date.now())));
        }
      }
      const callable = target(app) !== null;
      let shown = false;
      if (ready) {
        const win = appWindow();
        shown = await painted(win, paintMs);
        if (!shown) shown = await repaint(app, win);
      }
      const state = layout(view());
      return {
        ready: ready && shown,
        answered: ready,
        painted: shown,
        url: view()?.getAttribute('src'),
        ...(revived ? { recreated: revived } : {}),
        ...(ready && !shown ? { error: app + ' answers commands but has not painted a frame (the craft panel is ' + describe(state) + '); it must be on screen with a real size (thebird_layout show panel:craft). commands and execute may still work, render needs a painted frame. Call wait again.' } : {}),
        ...(callable && !ready ? { error: app + ' is loaded but its command channel does not answer yet; the craft panel must be on screen and focused (thebird_layout show panel:craft). Call wait again, or open {app} to reload it.' + tail() } : {}),
        ...(!ready && frameLines().length ? { frameConsole: frameLines() } : {}),
      };
    },
    async commands({ app, filter, offset = 0, limit, brief = false }) {
      const listed = await call(app, 'commands');
      const all = Array.isArray(listed) ? listed : listed?.commands ?? [];
      const word = filter?.toLowerCase();
      const matches = word ? all.filter((command) => JSON.stringify(command).toLowerCase().includes(word)) : all;
      const shape = brief ? ({ id, label }) => ({ id, label }) : word ? ({ id, label, params, enabled }) => ({ id, label, params, enabled }) : (command) => command.id ?? command;
      const start = Math.max(0, Number(offset) || 0);
      const size = Math.max(1, Number(limit) || (brief || !word ? PAGE_SIZE.brief : PAGE_SIZE.detail));
      let shown = matches.slice(start, start + size).map(shape);
      while (shown.length > 1 && JSON.stringify(shown).length > OUTPUT_LIMIT) shown = shown.slice(0, -1);
      const end = start + shown.length;
      return { total: matches.length, offset: start, count: shown.length, next: end < matches.length ? end : null, [word || brief ? 'commands' : 'ids']: shown, hint: word ? 'next is the offset of the following page; brief: true lists id and label only' : 'pass filter for parameters' };
    },
    async execute({ app, id, params = {} }) {
      let sent = params;
      if (OPENS_FILE.test(id) && String(params.path ?? '').startsWith('/') && params.data === undefined) {
        const { base64 } = await needFs()({ op: 'readBase64', path: params.path });
        sent = { ...params, path: baseName(params.path), data: base64 };
      }
      const win = await gate(app);
      const saves = instrument(win);
      win.__thebirdSaveName = params.path ? baseName(params.path) : '';
      const saving = SAVES_FILE.test(id);
      const asked = saving && Boolean(params.path);
      const store = async (path, base64) => {
        const bytes = bytesOfBase64(base64);
        await needFs()({ op: 'write', path, base64 });
        const info = await needFs()({ op: 'stat', path });
        if (!info?.exists || info.size !== bytes.length) throw new Error('wrote ' + path + ' but the sandbox file system reports ' + (info?.exists ? info.size + ' bytes, not ' + bytes.length : 'no such file'));
        return { path, bytes: info.size };
      };
      const perform = async (commandId, args) => {
        const mark = saves.length;
        const outcome = { written: [] };
        try {
          outcome.result = await call(app, 'execute', commandId, args);
        } catch (error) {
          outcome.error = error;
        }
        const wanted = saving && typeof outcome.result?.base64 !== 'string';
        for (const until = Date.now() + captureMs; wanted && saves.length === mark && !outcome.error && Date.now() < until; ) await pause(CAPTURE_POLL_MS);
        await pause(50);
        if (asked && typeof outcome.result?.base64 === 'string') {
          outcome.written.push(await store(inWorkspace(params.path), outcome.result.base64));
          outcome.result = { ...outcome.result, base64: undefined, base64Chars: outcome.result.base64.length };
        }
        const caught = saves.splice(mark);
        for (const save of caught) {
          const lone = caught.length === 1 && params.path;
          const path = inWorkspace(lone || (params.path && baseName(params.path) === baseName(save.name)) ? params.path : '', save.name);
          outcome.written.push(await store(path, base64Of(new Uint8Array(await save.blob.arrayBuffer()))));
        }
        return outcome;
      };
      let outcome = await perform(id, sent);
      const tried = [id + (outcome.error ? ' failed: ' + String(outcome.error.message ?? outcome.error) : ' answered ' + (JSON.stringify(outcome.result) ?? 'nothing') + ' and handed the page no file')];
      if (asked && !outcome.written.length) {
        const refused = outcome.error && NO_FILE_SYSTEM.test(String(outcome.error.message ?? outcome.error));
        if (outcome.error && !refused) throw outcome.error;
        const { path, ...bare } = sent;
        const format = BYTE_FORMATS.has(extensionOf(params.path)) ? extensionOf(params.path) : FORMAT_OF_COMMAND[id];
        const fallbacks = [...(refused ? [[id, bare]] : []), ...(format && id !== 'file.saveBytes' ? [['file.saveBytes', { format }]] : [])];
        for (const [commandId, args] of fallbacks) {
          const next = await perform(commandId, args);
          tried.push(commandId + (next.error ? ' failed: ' + String(next.error.message ?? next.error) : ' answered ' + (JSON.stringify(next.result) ?? 'nothing') + (next.written.length ? '' : ' and handed the page no file')));
          if (next.written.length) {
            outcome = { ...next, via: commandId === id ? undefined : commandId };
            break;
          }
        }
      }
      if (outcome.error && !outcome.written.length && !asked) throw outcome.error;
      if (saving && !outcome.written.length && (asked || outcome.result == null)) throw new Error(id + ' wrote no file' + (params.path ? ' at ' + params.path : '') + ': ' + tried.join('; ') + '. The app has no file system in the browser; a path is written only when the app hands the page its bytes (a download, the file picker or a base64 answer).');
      const { result, written, via } = outcome;
      return clipped(written.length ? { result, savedTo: written, ...(via ? { via } : {}) } : { result });
    },
    async inspect({ app, ui }) {
      return clipped(await call(app, ui ? 'uiInspect' : 'docInspect'));
    },
    async render({ app, path }) {
      const state = await present(app);
      if (!state.ok) throw new Error('render: the craft panel has no layout after show and focus (' + describe(state) + '), so ' + app + ' cannot paint. Show it (thebird_layout show panel:craft) and call render again.');
      const win = await gate(app);
      let shot = null;
      let failure = null;
      for (let attempt = 0; attempt < 2 && !shot; attempt++) {
        const ticks = attempt === 0 ? null : await repaint(app, win);
        try {
          shot = await dispatch(app, 'screenshot', [], renderMs);
        } catch (error) {
          failure = error === TIMED_OUT ? new Error('no screenshot within ' + renderMs / 1000 + ' s (' + (ticks === false ? 'the frame does not paint, ' : '') + describe(layout(view())) + ')') : error;
        }
      }
      if (!shot) throw new Error(String(failure.message ?? failure) + ': ' + app + ' paints only while its craft panel is on screen and focused. Show it (thebird_layout show panel:craft, or focus the craft panel) and call render again.' + tail());
      const out = inWorkspace(path, app + '-render.png');
      const data = shot?.base64 ?? String(shot?.data ?? '').replace(/^data:[^,]*,/, '');
      await needFs()({ op: 'write', path: out, base64: data });
      return { path: out, width: shot?.width, height: shot?.height, mime: shot?.mime ?? 'image/png' };
    },
  };
  for (const name of SERIAL) {
    const run = api[name];
    api[name] = (input) => exclusive(() => run(input));
  }
  return api;
};

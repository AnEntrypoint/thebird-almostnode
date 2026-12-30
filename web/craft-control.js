import { gifToMp4 } from './craft-video.js';
import { encodeGif } from './craft-ffmpeg.js';
const CHANNEL = { commands: 'ui.commands', execute: 'ui.command', docInspect: 'ui.state', uiInspect: 'ui.inspect', screenshot: 'ui.screenshot' };
const CALLABLE = ['request', 'execute', 'commands', 'command'];
const OPENS_FILE = /^(?:open|recover|compare|file\.(?:open|openBytes|newFromTemplate|import\w*))$/;
const BYTE_KEYS = ['data', 'base64', 'dataBase64'];
const SAVES_FILE = /^file\.(save|export)/;
const NO_FILE_SYSTEM = /no file system/i;
const NO_ENCODER = /thread pool|operation not supported on this platform|no encoder registered|is not available/i;
const VIDEO_FORMAT = /^(?:mp4|h\.?26[45]|hevc|video\/mp4)$/i;
const HEVC_FORMAT = /^(?:h\.?265|hevc)$/i;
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
const ENGINE_MS = 3000;
const ENGINE_PROBE = 'thebird.noop';
const FIT_BELOW = 0.6;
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
const MIME_OF = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac' };
const STALE_IMPORT = /imported again|earlier browser session/i;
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
const PROBE_SIDE = 16;
const canvasShot = (win) => {
  const document = win.document;
  const canvases = [...(document?.querySelectorAll?.('canvas') ?? [])].filter((canvas) => canvas.width > 0 && canvas.height > 0).sort((a, b) => b.width * b.height - a.width * a.height);
  for (const canvas of canvases) {
    const probe = document.createElement('canvas');
    probe.width = PROBE_SIDE;
    probe.height = PROBE_SIDE;
    const context = probe.getContext('2d');
    let url = null;
    try {
      context.drawImage(canvas, 0, 0, PROBE_SIDE, PROBE_SIDE);
      if (context.getImageData(0, 0, PROBE_SIDE, PROBE_SIDE).data.some((value, index) => index % 4 === 3 && value > 0)) url = canvas.toDataURL('image/png');
    } catch {
      url = null;
    }
    if (url) return { data: url, width: canvas.width, height: canvas.height };
  }
  return null;
};
const paramNames = (command) => {
  const declared = command?.params ?? command?.parameters ?? command?.schema;
  if (Array.isArray(declared)) return declared.map((entry) => entry?.name ?? entry?.id ?? entry).filter((name) => typeof name === 'string');
  const props = declared?.properties ?? declared;
  return props && typeof props === 'object' ? Object.keys(props) : [];
};
const signatureOf = (command) => {
  const declared = command?.params ?? command?.parameters ?? command?.schema;
  if (typeof declared === 'string') return declared;
  return declared ? JSON.stringify(declared) : '';
};
const bytesShape = (signature) => {
  if (/dataBase64/.test(signature)) return (name, data) => ({ name, dataBase64: data });
  if (/\{name, base64\}/.test(signature)) return (name, data) => ({ name, base64: data });
  if (/data \(base64\) \+ name|\{name, data|data: base64, name/.test(signature)) return (name, data) => ({ name, data });
  if (/\bdata\b/.test(signature)) return (name, data) => ({ path: name, data });
  return null;
};
const workspacePaths = (args) => [args.path, ...(Array.isArray(args.paths) ? args.paths : [])].filter((value) => typeof value === 'string' && value.startsWith('/'));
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

export const createCraftControl = ({ doc = globalThis.document, fsOp = null, show = () => {}, probeMs = PROBE_MS, captureMs = CAPTURE_MS, startupMs = STARTUP_MS, settleMs = SETTLE_MS, layoutMs = LAYOUT_MS, paintMs = PAINT_MS, renderMs = RENDER_MS, engineMs = ENGINE_MS, stallMs = STALL_MS, teardownMs = TEARDOWN_MS, transcode = gifToMp4, encode = encodeGif, surface = null } = {}) => {
  const place = surface ? 'desktop window' : 'craft panel';
  const bring = surface ? 'thebird_craft open {app} brings the window forward' : 'thebird_layout show panel:craft';
  const watched = new WeakSet();
  let releaseCapture = null;
  let fallback = null;
  const born = new WeakMap();
  const seen = new WeakMap();
  const ring = [];
  const hooked = new WeakMap();
  let strikes = 0;
  let frames = 0;
  let recreating = null;
  let fitted = null;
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
  const view = () => {
    if (surface) return surface.frame() ?? (fallback ??= doc.createElement('iframe'));
    return doc?.getElementById('craft-view') ?? (fallback ??= Object.assign(doc.body.appendChild(doc.createElement('iframe')), { id: 'craft-control-frame', style: 'position:fixed;left:-10000px;top:0;width:1000px;height:720px;border:0' }));
  };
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
    if (surface) {
      const own = bare(frame.getAttribute('src'));
      release(frame);
      await pause(teardownMs);
      seen.delete(windowOf(frame));
      frame.setAttribute('src', own);
      born.set(frame, Date.now());
      lane = { tail: Promise.resolve() };
      watch(frame, app);
      return frame;
    }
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
  const sizeOf = (frame) => {
    const rect = frame?.getBoundingClientRect?.();
    return rect ? { width: frame.offsetWidth || rect.width, height: frame.offsetHeight || rect.height } : null;
  };
  const clipOf = (frame) => {
    const rect = frame?.getBoundingClientRect?.();
    if (rect?.top === undefined) return null;
    const view = frame.ownerDocument?.defaultView;
    let clip = { left: 0, top: 0, right: view?.innerWidth ?? Infinity, bottom: view?.innerHeight ?? Infinity };
    for (let node = frame.parentElement; node?.getBoundingClientRect; node = node.parentElement) {
      const css = view?.getComputedStyle?.(node);
      if (css && (css.overflowX !== 'visible' || css.overflowY !== 'visible')) {
        const box = node.getBoundingClientRect();
        clip = { left: Math.max(clip.left, box.left), top: Math.max(clip.top, box.top), right: Math.min(clip.right, box.right), bottom: Math.min(clip.bottom, box.bottom) };
      }
      if (css?.position === 'fixed') break;
    }
    return clip;
  };
  const exposure = (frame) => {
    const size = sizeOf(frame);
    const clip = clipOf(frame);
    if (!size || !clip) return null;
    const rect = frame.getBoundingClientRect();
    const width = Math.max(0, Math.min(rect.right, clip.right) - Math.max(rect.left, clip.left));
    const height = Math.max(0, Math.min(rect.bottom, clip.bottom) - Math.max(rect.top, clip.top));
    return { width: Math.round(width), height: Math.round(height), clipWidth: Math.round(clip.right - clip.left), clipHeight: Math.round(clip.bottom - clip.top), share: width && height ? (width * height) / (rect.width * rect.height) : 0 };
  };
  const layout = (frame) => {
    const size = sizeOf(frame);
    if (!size) return { ok: true, width: null, height: null, display: null };
    const css = frame.ownerDocument?.defaultView?.getComputedStyle?.(frame);
    const rendered = frame.isConnected !== false && css?.display !== 'none' && css?.visibility !== 'hidden' && (frame.checkVisibility?.({ visibilityProperty: true }) ?? true);
    const shown = exposure(frame);
    return { ok: rendered && size.width >= MIN_SIDE && size.height >= MIN_SIDE, width: Math.round(size.width), height: Math.round(size.height), display: css?.display ?? null, rendered, ...(shown ? { visibleWidth: shown.width, visibleHeight: shown.height, panelWidth: shown.clipWidth, panelHeight: shown.clipHeight, share: shown.share } : {}), ...(fitted ? { fitted: fitted.scale } : {}) };
  };
  const appSize = (frame) => {
    try {
      const win = windowOf(frame);
      const canvas = win?.document?.querySelector?.('canvas');
      return win?.innerWidth ? 'app viewport ' + win.innerWidth + '×' + win.innerHeight + (canvas ? ', canvas ' + canvas.width + '×' + canvas.height : '') + ', pixel ratio ' + win.devicePixelRatio : '';
    } catch {
      return '';
    }
  };
  const describe = (state, frame = null) => {
    if (state.width === null) return 'no layout information';
    const shown = state.visibleWidth === undefined ? '' : ', of which ' + state.visibleWidth + '×' + state.visibleHeight + ' px is visible in a ' + state.panelWidth + '×' + state.panelHeight + ' px panel' + (state.fitted ? ', scaled to ' + Math.round(state.fitted * 100) + '% to fit' : '');
    const inside = frame ? appSize(frame) : '';
    return state.width + '×' + state.height + ' px' + shown + (state.rendered === false ? ', not rendered (display none, visibility hidden or detached)' : '') + (inside ? ', ' + inside : '');
  };
  const fit = (frame) => {
    const shown = exposure(frame);
    if (fitted || !shown || shown.share >= FIT_BELOW || !frame.style) return;
    frame.scrollIntoView?.({ block: 'start', inline: 'start' });
    const now = exposure(frame);
    const size = sizeOf(frame);
    const scale = Math.min(1, now.clipWidth / size.width, now.clipHeight / size.height);
    if (scale >= 1) return;
    fitted = { frame, scale, transform: frame.style.transform, origin: frame.style.transformOrigin };
    frame.style.transformOrigin = '0 0';
    frame.style.transform = 'scale(' + scale + ')';
  };
  const unfit = () => {
    if (!fitted) return;
    const { frame, transform, origin } = fitted;
    fitted = null;
    frame.style.transform = transform ?? '';
    frame.style.transformOrigin = origin ?? '';
  };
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
    fit(frame);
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
    const size = sizeOf(frame);
    if (frame?.style && size?.width > MIN_SIDE) {
      const width = frame.style.width;
      frame.style.width = size.width - 1 + 'px';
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
    const capturing = () => !surface || win.__thebirdCapturing === true;
    const create = win.URL.createObjectURL.bind(win.URL);
    win.URL.createObjectURL = (object) => {
      const url = create(object);
      if (capturing()) blobs.set(url, object);
      return url;
    };
    const click = win.HTMLAnchorElement.prototype.click;
    win.HTMLAnchorElement.prototype.click = function captured() {
      if (capturing() && this.download && blobs.has(this.href)) return void saves.push({ name: this.download, blob: blobs.get(this.href) });
      return click.call(this);
    };
    const picker = win.showSaveFilePicker;
    win.showSaveFilePicker = async (options = {}) => {
      if (!capturing()) return picker.call(win, options);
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
    return new Error(app + ' is not running in the ' + place + ' yet: call thebird_craft open, then wait.' + replaced + stuck + (frame?.getAttribute?.('src') ? tail() : ''));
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
    instrument(win);
    return true;
  };
  const engine = async (app, limit = engineMs) => {
    if (!target(app)) return false;
    const win = appWindow();
    if (win.__thebirdEngine === app) return true;
    try {
      await dispatch(app, 'execute', [ENGINE_PROBE, {}], limit);
    } catch (error) {
      if (error === TIMED_OUT) return false;
    }
    win.__thebirdEngine = app;
    strikes = 0;
    return true;
  };
  const alive = async (app, needEngine) => (await probe(app)) && (!needEngine || (await engine(app)));
  const stalled = (app) => {
    const frame = view();
    if (!frame?.getAttribute?.('src')) return false;
    if (panicOf(frame)) return true;
    return target(app) ? Date.now() - (seen.get(appWindow()) ?? Date.now()) > stallMs : Date.now() - bornAt(frame) > startupMs;
  };
  const silent = (app, win, frame) => {
    const state = layout(frame);
    const panic = panicOf(frame);
    const engineOnly = win.__thebirdAnswered === app;
    const what = engineOnly ? 'answers commands but not execute (engine.execute, a no-op unknown command, did not reply within ' + engineMs / 1000 + ' s, repeatedly; its update loop is not running' : 'is loaded in the ' + place + ' but its command channel does not answer (no reply within ' + probeMs / 1000 + ' s, repeatedly';
    return new Error(app + ' ' + what + ', ' + Math.round((Date.now() - (seen.get(win) ?? Date.now())) / 1000) + ' s after its API appeared; the frame is ' + describe(state, frame) + (panic ? '; the app crashed: ' + panic : '') + ')' + tail() + ' It paints and answers only while its ' + place + ' is on screen with a real size (' + bring + '): then call thebird_craft wait {app}; if it still does not answer, call thebird_craft open {app} again, which reloads it in a fresh frame.');
  };
  const gate = async (app, needEngine = false) => {
    if (!target(app)) throw notRunning(app);
    if (!(await alive(app, needEngine))) {
      const frame = view();
      const win = appWindow();
      await present(app);
      await nudge(win);
      const until = Math.max(Date.now() + probeMs, (seen.get(win) ?? 0) + settleMs);
      while (!(await alive(app, needEngine))) {
        if (Date.now() >= until || appWindow() !== win || panicOf(frame)) throw silent(app, win, frame);
        await pause(GATE_POLL_MS);
      }
    }
    return appWindow();
  };
  const call = async (app, method, ...args) => {
    await gate(app, method === 'execute');
    return dispatch(app, method, args);
  };
  const openForm = async (app, id) => {
    const listed = await call(app, 'commands');
    const all = Array.isArray(listed) ? listed : listed?.commands ?? [];
    const find = (key) => all.find((entry) => (entry?.id ?? entry) === key);
    const assumed = { id, shape: (name, data) => ({ path: name, data }) };
    const candidates = [id, id + 'Bytes', ...(id === 'file.open' ? ['file.newFromTemplate'] : [])];
    for (const key of candidates) {
      const shape = bytesShape(signatureOf(find(key)));
      if (shape) return { id: key, shape };
    }
    return surface && signatureOf(find(id)) ? null : assumed;
  };
  const needFs = () => {
    if (typeof fsOp !== 'function') throw new Error('file access is not available on this page');
    return fsOp;
  };

  const api = {
    async mount(app, url, { recover = false } = {}) {
      await recreating;
      if (surface) {
        const frame = await surface.open(startupMs);
        if (!born.has(frame)) born.set(frame, Date.now());
        if (!watched.has(frame)) {
          watched.add(frame);
          watch(frame, app);
        }
        const reloaded = recover && Boolean(panicOf(frame) || (target(app) ? !(await probe(app)) : Date.now() - bornAt(frame) > startupMs));
        if (reloaded) await fresh(frame, frame.getAttribute('src'), app);
        return { url: frame.getAttribute('src'), ready: answered(app), window: 'desktop', ...(reloaded ? { reloaded } : {}) };
      }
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
      let answered = await probe(app);
      let executes = answered && (await engine(app));
      if (!(answered && executes) && target(app)) await present(app, Math.min(layoutMs, ms));
      let revived = 0;
      while (!(answered && executes) && Date.now() < until) {
        await pause(POLL_MS);
        answered = await probe(app);
        executes = answered && (await engine(app));
        if (!(answered && executes) && revived < TEARDOWN_STEPS.length && stalled(app)) {
          revived++;
          const frame = view();
          await fresh(frame, bare(frame.getAttribute('src')), app);
          await present(app, Math.min(layoutMs, Math.max(0, until - Date.now())));
          answered = await probe(app);
          executes = answered && (await engine(app));
        }
      }
      const callable = target(app) !== null;
      let shown = false;
      if (answered && executes) {
        const win = appWindow();
        shown = await painted(win, paintMs);
        if (!shown) shown = await repaint(app, win);
      }
      const state = layout(view());
      const where = describe(state, view());
      unfit();
      return {
        ready: answered && executes && shown,
        answered,
        executeAnswered: executes,
        painted: shown,
        frame: where,
        url: view()?.getAttribute('src'),
        ...(revived ? { recreated: revived } : {}),
        ...(answered && executes && !shown ? { error: app + ' answers commands but has not painted a frame (the ' + place + ' is ' + where + '); it must be on screen with a real size (' + bring + '). commands and execute may still work, render needs a painted frame. Call wait again.' } : {}),
        ...(answered && !executes ? { error: app + ' answers commands but not execute: a no-op engine.execute got no reply within ' + engineMs / 1000 + ' s, so its update loop is not running and a real command would hang (the frame is ' + where + '). The ' + place + ' must be on screen and focused (' + bring + '). Call wait again, or open {app} to reload it.' + tail() } : {}),
        ...(callable && !answered ? { error: app + ' is loaded but its command channel does not answer yet (the frame is ' + where + '); the ' + place + ' must be on screen and focused (' + bring + '). Call wait again, or open {app} to reload it.' + tail() } : {}),
        ...(!(answered && executes) && frameLines().length ? { frameConsole: frameLines() } : {}),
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
      let command = id;
      const opens = OPENS_FILE.test(id) && BYTE_KEYS.every((key) => params[key] === undefined);
      const sandboxed = SAVES_FILE.test(id) ? [] : workspacePaths(params);
      if (opens && sandboxed.length === 1) {
        const form = await openForm(app, id);
        if (form) {
          const { path, paths, ...rest } = params;
          sent = { ...rest, ...form.shape(baseName(sandboxed[0]), (await needFs()({ op: 'readBase64', path: sandboxed[0] })).base64) };
          command = form.id;
        }
      }
      if (surface && opens && sandboxed.length && sent === params) {
        await gate(app, true);
        for (const path of sandboxed) await surface.openFile(path);
        return { result: null, opened: sandboxed, via: 'desktop', note: id + ' takes a path the app cannot read, so the desktop handed the file to the app; check with inspect' };
      }
      let declared = [];
      if (sandboxed.length && sent === params) {
        const listed = await call(app, 'commands');
        declared = paramNames((Array.isArray(listed) ? listed : listed?.commands ?? []).find((command) => (command?.id ?? command) === id));
        const loaded = declared.includes('files') || (declared.includes('data') && sandboxed.length === 1)
          ? await Promise.all(sandboxed.map(async (path) => ({ name: baseName(path), type: MIME_OF[extensionOf(path)] ?? 'application/octet-stream', data: (await needFs()({ op: 'readBase64', path })).base64 })))
          : null;
        if (loaded) {
          const { path, paths, ...rest } = params;
          sent = declared.includes('files') ? { ...rest, files: loaded } : { ...rest, path: loaded[0].name, data: loaded[0].data };
        }
      }
      const win = await gate(app, true);
      const saves = instrument(win);
      if (surface) {
        win.__thebirdCapturing = true;
        const release = surface.capture((name, bytes) => saves.push({ name, blob: new win.Blob([bytes]) }));
        releaseCapture = () => {
          win.__thebirdCapturing = false;
          release();
        };
      }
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
      let outcome = await perform(command, sent);
      if (outcome.error && sandboxed.length && sent === params && STALE_IMPORT.test(String(outcome.error.message ?? outcome.error))) {
        throw new Error(String(outcome.error.message ?? outcome.error) + ' (' + sandboxed.join(', ') + ' is in the sandbox file system, which the app cannot read; ' + id + ' declares ' + (declared.length ? declared.join(', ') : 'no parameters') + ', none of which takes file bytes. Use a command that takes bytes, found with commands filter "import" or "open", or the app\'s file picker.)');
      }
      const tried = [id + (outcome.error ? ' failed: ' + String(outcome.error.message ?? outcome.error) : ' answered ' + (JSON.stringify(outcome.result) ?? 'nothing') + ' and handed the page no file')];
      const reencode = async (gifBytes, wanted) => {
        const failures = [];
        const attempt = async (codec, how) => {
          try {
            return how === 'browser' ? { ...(await transcode(gifBytes)), codec } : { ...(await encode(gifBytes, codec)), codec };
          } catch (error) {
            failures.push(codec + ' with ' + (how === 'browser' ? 'the browser' : 'ffmpeg.wasm') + ': ' + String(error.message ?? error));
            return null;
          }
        };
        const unavailable = wanted === 'hevc' ? 'H.265 cannot be produced here (its software encoder needs threads this build does not have and the browser has no H.265 encoder), so this file is H.264. ' : '';
        for (const how of ['browser', 'ffmpeg']) {
          const made = await attempt('h264', how);
          if (made) return { ...made, note: unavailable + 'the app has no ' + (wanted === 'hevc' ? 'H.265' : 'H.264') + ' encoder here (its wasm build has no threads), so its GIF export was re-encoded ' + (how === 'browser' ? 'with the browser (WebCodecs)' : 'with ffmpeg.wasm, loaded on demand') + '; colours are limited to the GIF palette' };
        }
        return { bytes: null, note: 'no video encoder could run (' + failures.join('; ') + '), so the app\'s GIF export is saved as a .gif instead; export a GIF or PNG sequence, or try again online' };
      };
      const wantsMp4 = /\.mp4$/i.test(String(params.path ?? '')) || Object.values(sent).some((value) => typeof value === 'string' && VIDEO_FORMAT.test(value));
      if (asked && wantsMp4 && !outcome.written.length && outcome.error && NO_ENCODER.test(String(outcome.error.message ?? outcome.error))) {
        const { path, ...bare } = sent;
        const asGif = Object.fromEntries(Object.entries(bare).map(([key, value]) => [key, typeof value === 'string' && VIDEO_FORMAT.test(value) ? 'gif' : value]));
        const gif = await perform(id, asGif);
        tried.push(id + ' as gif ' + (gif.error ? 'failed: ' + String(gif.error.message ?? gif.error) : gif.written.length ? 'wrote the GIF' : 'handed the page no file'));
        if (!gif.written.length) throw new Error(id + ' wrote no MP4 at ' + params.path + ': the app has no H.264 encoder in this browser (' + String(outcome.error.message ?? outcome.error) + ') and its GIF export did not produce a file either: ' + tried.join('; '));
        const target = gif.written[0].path;
        const source = await needFs()({ op: 'readBase64', path: target });
        const gifBytes = bytesOfBase64(source.base64);
        const wanted = Object.values(sent).some((value) => typeof value === 'string' && HEVC_FORMAT.test(value)) ? 'hevc' : 'h264';
        const made = await reencode(gifBytes, wanted);
        if (made.bytes) {
          outcome = { written: [await store(target, base64Of(made.bytes))], result: { width: made.width, height: made.height, frames: made.frames }, via: 'gif-to-mp4', codec: made.codec, note: made.note };
        } else {
          const gifPath = target.replace(/\.[A-Za-z0-9]+$/, '') + '.gif';
          await needFs()({ op: 'remove', path: target });
          outcome = { written: [await store(gifPath, source.base64)], result: null, via: 'gif', codec: 'gif', note: made.note };
        }
      }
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
      const { result, written, via, codec, note } = outcome;
      return clipped(written.length ? { result, savedTo: written, ...(via ? { via } : {}), ...(codec ? { codec } : {}), ...(note ? { note } : {}) } : { result });
    },
    async inspect({ app, ui }) {
      return clipped(await call(app, ui ? 'uiInspect' : 'docInspect'));
    },
    async render({ app, path }) {
      const state = await present(app);
      if (!state.ok) throw new Error('render: the ' + place + ' has no layout after show and focus (' + describe(state, view()) + '), so ' + app + ' cannot paint. Show it (' + bring + ') and call render again.');
      const win = await gate(app);
      let shot = null;
      let failure = null;
      for (let attempt = 0; attempt < 2 && !shot; attempt++) {
        const ticks = attempt === 0 ? null : await repaint(app, win);
        try {
          shot = await dispatch(app, 'screenshot', [], renderMs);
        } catch (error) {
          failure = error === TIMED_OUT ? new Error('no screenshot within ' + renderMs / 1000 + ' s (' + (ticks === false ? 'the frame does not paint, ' : '') + describe(layout(view()), view()) + ')') : error;
        }
      }
      const drawn = shot ? null : canvasShot(win);
      if (drawn) {
        const out = inWorkspace(path, app + '-render.png');
        await needFs()({ op: 'write', path: out, base64: drawn.data.replace(/^data:[^,]*,/, '') });
        return { path: out, width: drawn.width, height: drawn.height, mime: 'image/png', via: 'canvas', note: 'the frame is not painting (' + String(failure.message ?? failure) + '), so this is the last picture drawn on the largest canvas, which may be older than the document' };
      }
      if (!shot) throw new Error(String(failure.message ?? failure) + ': ' + app + ' paints only while its ' + place + ' is on screen and focused. Show it (' + bring + ') and call render again.' + tail());
      const out = inWorkspace(path, app + '-render.png');
      const data = shot?.base64 ?? String(shot?.data ?? '').replace(/^data:[^,]*,/, '');
      await needFs()({ op: 'write', path: out, base64: data });
      return { path: out, width: shot?.width, height: shot?.height, mime: shot?.mime ?? 'image/png' };
    },
  };
  for (const name of SERIAL) {
    const run = api[name];
    api[name] = (input) => exclusive(async () => {
      try {
        return await run(input);
      } finally {
        releaseCapture?.();
        releaseCapture = null;
        unfit();
      }
    });
  }
  return api;
};

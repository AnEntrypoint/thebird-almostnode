const CHANNEL = { commands: 'ui.commands', execute: 'ui.command', docInspect: 'ui.state', uiInspect: 'ui.inspect', screenshot: 'ui.screenshot' };
const CALLABLE = ['request', 'execute', 'commands', 'command'];
const OPENS_FILE = /^file\.(open|newFromTemplate)$/;
const SAVES_FILE = /^file\.(save|export)/;
const NO_FILE_SYSTEM = /no file system/i;
const PAGE_SIZE = { detail: 20, brief: 100 };
const OUTPUT_LIMIT = 24000;
const POLL_MS = 250;
const WAKE_MS = 150;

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

export const createCraftControl = ({ doc = globalThis.document, fsOp = null, show = () => {} } = {}) => {
  let fallback = null;
  const view = () => doc?.getElementById('craft-view') ?? (fallback ??= Object.assign(doc.body.appendChild(doc.createElement('iframe')), { id: 'craft-control-frame', style: 'position:fixed;left:-10000px;top:0;width:1000px;height:720px;border:0' }));
  const appWindow = () => view()?.contentWindow ?? null;
  const target = (app) => {
    try {
      const candidate = appWindow()?.[app];
      return CALLABLE.some((name) => typeof candidate?.[name] === 'function') ? candidate : null;
    } catch {
      return null;
    }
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
  const running = (app) => {
    const present = target(app) !== null;
    if (present) instrument(appWindow());
    return present;
  };
  const wake = (win) => {
    const canvas = win?.document?.querySelector('canvas');
    if (!canvas) return;
    const box = canvas.getBoundingClientRect();
    const at = { clientX: box.left + box.width / 2 + Math.random() * 4, clientY: box.top + box.height / 2 + Math.random() * 4, bubbles: true, pointerType: 'mouse' };
    canvas.dispatchEvent(new win.PointerEvent('pointermove', at));
    canvas.dispatchEvent(new win.MouseEvent('mousemove', at));
  };
  const call = async (app, method, ...args) => {
    const api = target(app);
    if (!api) throw new Error(app + ' is not running in the craft panel yet: call thebird_craft open, then wait');
    const win = appWindow();
    instrument(win);
    const waking = setInterval(() => wake(win), WAKE_MS);
    try {
      const channel = typeof api.request === 'function' && CHANNEL[method] ? () => api.request(CHANNEL[method], method === 'execute' ? { id: args[0], params: args[1] ?? {} } : {}) : null;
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
    } finally {
      clearInterval(waking);
    }
  };
  const needFs = () => {
    if (typeof fsOp !== 'function') throw new Error('file access is not available on this page');
    return fsOp;
  };

  return {
    async mount(app, url) {
      const wanted = url + '?control';
      try {
        show(app);
      } catch {}
      const frame = view();
      if (frame.getAttribute('src') !== wanted) frame.setAttribute('src', wanted);
      frame.style.display = 'block';
      frame.scrollIntoView?.({ block: 'nearest' });
      return { url: wanted, ready: running(app) };
    },
    async ready(app, ms) {
      const until = Date.now() + ms;
      while (!running(app) && Date.now() < until) await new Promise((done) => setTimeout(done, POLL_MS));
      return { ready: running(app), url: view()?.getAttribute('src') };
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
      const win = appWindow() ?? {};
      const saves = instrument(win);
      const mark = saves.length;
      win.__thebirdSaveName = params.path ? baseName(params.path) : '';
      let result;
      try {
        result = await call(app, 'execute', id, sent);
      } catch (error) {
        if (!(SAVES_FILE.test(id) && 'path' in sent && NO_FILE_SYSTEM.test(String(error.message ?? error)))) throw error;
        const { path, ...bare } = sent;
        result = await call(app, 'execute', id, bare);
      }
      await new Promise((done) => setTimeout(done, 50));
      const savedTo = [];
      if (SAVES_FILE.test(id) && params.path && typeof result?.base64 === 'string') {
        const bytes = Uint8Array.from(atob(result.base64), (char) => char.charCodeAt(0));
        const path = inWorkspace(params.path);
        await needFs()({ op: 'write', path, base64: result.base64 });
        savedTo.push({ path, bytes: bytes.length });
        result = { ...result, base64: undefined, base64Chars: result.base64.length };
      }
      for (const save of saves.splice(mark)) {
        const path = inWorkspace(params.path && baseName(params.path) === baseName(save.name) ? params.path : '', save.name);
        const bytes = new Uint8Array(await save.blob.arrayBuffer());
        await needFs()({ op: 'write', path, base64: base64Of(bytes) });
        savedTo.push({ path, bytes: bytes.length });
      }
      return clipped(savedTo.length ? { result, savedTo } : { result });
    },
    async inspect({ app, ui }) {
      return clipped(await call(app, ui ? 'uiInspect' : 'docInspect'));
    },
    async render({ app, path }) {
      try {
        show(app);
      } catch {}
      view()?.focus?.();
      const shot = await call(app, 'screenshot').catch((error) => {
        if (!target(app)) throw error;
        throw new Error(String(error.message ?? error) + ': ' + app + ' paints only while its craft panel is on screen and focused. Show it (thebird_layout show panel:craft, or focus the craft panel) and call render again.');
      });
      const out = inWorkspace(path, app + '-render.png');
      const data = shot?.base64 ?? String(shot?.data ?? '').replace(/^data:[^,]*,/, '');
      await needFs()({ op: 'write', path: out, base64: data });
      return { path: out, width: shot?.width, height: shot?.height, mime: shot?.mime ?? 'image/png' };
    },
  };
};
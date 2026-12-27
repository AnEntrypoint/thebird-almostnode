import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { hideDisplay } from 'unkernel-page/display.ts';
import { KW } from 'unkernel-page/kw.ts';
import { wm } from 'unkernel-page/wm.ts';
import { APPS, appFor } from './apps.js';
import { bridge } from './bridge.js';
import { CONVERTS } from './convert.js';
import { accepts, list, read, stampOf, write } from './files.js';
import { FILM_PART, chooseOutput, watchExports } from './video.js';

const HOME = '/workspace';
const SIZE = { w: 1080, h: 720, minW: 420, minH: 300 };
const MOVABLE = typeof Element.prototype.moveBefore === 'function' && (navigator.deviceMemory ?? 8) >= 4;
const PARKED_MOST = 2;
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
const SLOW = /Firefox\//.test(navigator.userAgent)
  ? 'Slow without the graphics card: turn on “Use hardware acceleration when available” in Settings › General › Performance, then restart Firefox.'
  : 'Slow without the graphics card: turn on “Use graphics acceleration when available” in browser Settings › System, then restart the browser.';
const UNBLURRED = ':root:has(.wm-body[data-app^="craft-"]) .wm-body[data-app="terminal"] { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }';
let graphics;
let hushed = false;
let lasting;
const seats = new Map();
const parked = new Map();
let yard;

export const craftUrl = (path) => new URL(`${import.meta.env.BASE_URL}craft/${path}`, location.href);

const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);
const folderOf = (path) => path.slice(0, path.lastIndexOf('/'));
const endingOf = (path) => /\.([^./]+)$/.exec(path.toLowerCase())?.[1] ?? '';
const savedAs = ({ app }, name) => (CONVERTS[app]?.[endingOf(name)] ? `${name.slice(0, name.lastIndexOf('.'))}.${CONVERTS[app].native}` : name);
const say = (error) => KW.ui.toast(error.message);
const download = ({ name, bytes }) => Object.assign(document.createElement('a'), { download: name, href: URL.createObjectURL(new Blob([bytes])) }).click();

let serving;
export const served = () => (serving ??= (async () => {
  const registration = await navigator.serviceWorker.register(craftUrl('worker.js'));
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  if (worker.state !== 'activated') await new Promise((resolve) => worker.addEventListener('statechange', () => worker.state === 'activated' && resolve()));
  return registration;
})().catch((error) => {
  serving = undefined;
  throw error;
}));

const tellWorker = async (message) => (await served()).active.postMessage(message);
const asked = new Set();
export const prefetch = (app) => {
  if (!APPS[app] || asked.has(app) || navigator.connection?.saveData) return;
  asked.add(app);
  tellWorker({ prefetch: app }).catch(() => asked.delete(app));
};

const unaccelerated = async () => {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  if (adapter && !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter)) return false;
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!gl) return true;
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const software = SOFTWARE.test(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return software;
};
const judged = () => (graphics ??= unaccelerated().then((software) => {
  if (software) document.head.append(Object.assign(document.createElement('style'), { textContent: UNBLURRED }));
  return software;
}));

const lot = () => (yard ??= document.body.appendChild(Object.assign(document.createElement('div'), { id: 'craft-parked', style: 'display:none' })));
const discard = (app) => {
  parked.get(app)?.frame.remove();
  parked.delete(app);
};
const freeze = (view) => {
  const request = view.requestAnimationFrame;
  const held = [];
  view.requestAnimationFrame = (step) => (held.push(step), 0);
  return () => {
    view.requestAnimationFrame = request;
    for (const step of held) request.call(view, step);
  };
};
const keepAlive = (seat) => {
  if (!MOVABLE || APPS[seat.app].plays || !seat.ready || seat.stale || seat.discarded || seat.stop || !seat.frame?.isConnected) return;
  discard(seat.app);
  parked.set(seat.app, seat);
  while (parked.size > PARKED_MOST) discard(parked.keys().next().value);
};
const park = (seat) => {
  seat.thaw = freeze(seat.frame.contentWindow);
  lot().moveBefore(seat.frame, null);
};

const post = (seat, type, fields, transfer = []) => (seat.bridge ? seat.bridge[type]?.(fields) : seat.frame.contentWindow.postMessage({ type: `${seat.app}:${type}`, ...fields }, location.origin, transfer));

const dirty = ({ edited, unsaved }) => edited || unsaved;

const entitle = (seat) => {
  wm.update(seat.id, { title: `${dirty(seat) ? '\u2022 ' : ''}${seat.path ? `${nameOf(seat.path)} \u2013 ` : ''}${APPS[seat.app].title}` });
};

const enter = ({ frame }) => {
  const { document } = frame.contentWindow;
  frame.focus();
  if (document.activeElement === document.body) document.querySelector('canvas')?.focus();
};

const fileAt = async (seat, path) => {
  const { bytes, stamp } = await read(path);
  return { path, stamp, file: new seat.frame.contentWindow.File([bytes], nameOf(path)) };
};

const keep = (seat, name, path, stamp, opened) => {
  const known = seat.files.get(savedAs(seat, name));
  const unsure = known && (!known.path || (opened && known.path !== path));
  seat.files.set(savedAs(seat, name), unsure ? {} : { path, stamp });
  Object.assign(seat, { path, stamp, folder: folderOf(path) });
  entitle(seat);
};

const bringLinked = async (seat, bytes) => {
  const app = seat.frame.contentWindow[seat.app];
  const linked = new Set([...new TextDecoder().decode(bytes).matchAll(APPS[seat.app].linked)].map(([, path]) => JSON.parse(path)));
  for (const { path } of await app.files()) linked.delete(path);
  if (linked.size === 0) return;
  const paths = await list(HOME);
  const found = [...linked].map(nameOf).map((name) => paths.find((path) => path === `${folderOf(seat.path)}/${name}`) ?? paths.find((path) => nameOf(path) === name)).filter(Boolean);
  await app.importFiles((await Promise.all(found.map((path) => fileAt(seat, path)))).map(({ file }) => file));
};

const load = async (seat) => {
  const { bytes, stamp } = await (seat.reading ?? read(seat.path));
  const name = nameOf(seat.path);
  Object.assign(seat, { edited: false, unsaved: false, reading: undefined });
  keep(seat, name, seat.path, stamp, true);
  if (APPS[seat.app].linked) await bringLinked(seat, bytes);
  post(seat, 'open', { name, bytes }, [bytes.buffer]);
};

const reload = async (seat) => {
  if (seat.ready && seat.path && !dirty(seat) && await stampOf(seat.path) !== seat.stamp) await load(seat);
};

const store = async (path, bytes, stamp) => {
  const kept = await write(path, bytes, stamp);
  if (kept) return kept;
  const sure = await KW.ui.ask({ title: `Replace ${nameOf(path)}?`, msg: stamp ? 'Another program changed this file after it was opened here.' : `${path} exists already.`, ok: 'Replace', danger: true });
  return sure ? write(path, bytes) : undefined;
};

const convert = (seat, bytes, from, to) => {
  if (from === to) return bytes;
  const { [to]: make, native } = CONVERTS[seat.app] ?? {};
  if (make && from === native) return make(seat.frame.contentWindow, bytes);
  throw new Error(`${APPS[seat.app].title} gave a .${from} file. Its own export makes other kinds.`);
};

const save = async (seat, message) => {
  const { name, bytes, id, saveAs, ask, export: copy } = message;
  const known = saveAs || copy ? undefined : seat.files.get(savedAs(seat, name));
  const adopted = !copy && (known?.path || saveAs || copy === false || (APPS[seat.app].saves?.test(name) ?? appFor(name) === seat.app));
  if (adopted) seat.unsaved = true;
  entitle(seat);
  const [path] = known?.path && !ask ? [known.path] : await seat.ask({ path: known?.path ?? `${seat.folder}/${name}` });
  if (!path) return;
  const [from, to] = [name, path].map(endingOf);
  const stamp = await store(path, new Uint8Array(await convert(seat, bytes, from, to)), path === known?.path ? known.stamp : '');
  if (!stamp) return;
  if (adopted) {
    seat.unsaved = false;
    keep(seat, name, path, stamp);
  }
  if (id !== undefined || !copy) post(seat, 'saved', { id });
  if (from !== to) KW.ui.toast(`Saved ${path}. Only a .${from} file keeps everything.`, { action: `Save as .${from}`, run: () => receive.save(seat, { ...message, saveAs: true }) });
  else if (path !== known?.path) KW.ui.toast(`Saved ${path}`);
};

const pick = async (seat, input) => {
  const { DataTransfer, Event } = seat.frame.contentWindow;
  const chosen = new DataTransfer();
  try {
    const paths = await seat.ask({ files: (await list(HOME)).filter((path) => accepts(input, path)), kinds: input.accept, multiple: input.multiple });
    for (const { path, stamp, file } of await Promise.all(paths.map((path) => fileAt(seat, path)))) {
      chosen.items.add(file);
      if (appFor(path) === seat.app) keep(seat, file.name, path, stamp, true);
    }
  } catch (error) {
    say(error);
  }
  input.files = chosen.files;
  input.dispatchEvent(new Event(chosen.files.length > 0 ? 'change' : 'cancel', { bubbles: true }));
};

const prepare = (seat) => {
  const page = seat.frame.contentWindow;
  for (const picker of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) delete page[picker];
  const { click } = page.HTMLInputElement.prototype;
  page.HTMLInputElement.prototype.click = function () {
    if (this.type !== 'file' || this.webkitdirectory) return click.call(this);
    pick(seat, this);
  };
  const { query, saves } = APPS[seat.app];
  const tell = (type, message) => receive[type](seat, message);
  if (query !== undefined) seat.bridge = bridge(page, saves, tell);
  if (seat.app === 'filmcraft') watchExports(page, tell);
};

const receive = {
  ready(seat, { version }) {
    seat.ready = true;
    post(seat, 'host', { version, export: true });
    if (wm.focused() === seat.id) enter(seat);
    if (seat.app === 'effectcraft') chooseOutput(seat.frame.contentWindow.effectcraft).catch(say);
    (seat.path ? load(seat) : Promise.resolve()).catch(say).then(seat.show);
  },
  dirty(seat, { dirty: edited }) {
    if (seat.edited === edited) return;
    seat.edited = edited;
    entitle(seat);
  },
  save(seat, message) {
    if (message.name.startsWith(FILM_PART)) return post(seat, 'saved', { id: message.id });
    seat.saving = seat.saving.then(() => save(seat, message)).catch((error) => KW.ui.toast(`${message.name} was not saved: ${error.message}`, { action: 'Download', run: () => download(message) }));
  },
  async film(seat, { name, film }) {
    if (seat.stop) return;
    seat.stop = new AbortController();
    const { signal } = seat.stop;
    const tell = (loaded, total) => seat.tell(`Making ${name}`, { loaded, total });
    tell(0, 0);
    try {
      const { makeMp4 } = await import('./film.js');
      receive.save(seat, { name, bytes: await makeMp4(seat.frame.contentWindow.filmcraft, film, tell, signal), export: true });
    } catch (error) {
      if (!signal.aborted) receive.failed(seat, { error: error.message });
    }
    seat.stop = undefined;
    seat.show();
  },
  failed(seat, { error }) {
    seat.show();
    KW.ui.toast(`${APPS[seat.app].title}: ${error}`);
  },
};

addEventListener('message', ({ source, data }) => {
  const seat = [...seats.values()].find(({ frame }) => frame?.contentWindow === source);
  if (seat && typeof data?.type === 'string') receive[data.type.split(':')[1]]?.(seat, data);
});
addEventListener('blur', () => setTimeout(() => {
  const seat = [...seats.values()].find(({ frame }) => frame === document.activeElement);
  if (seat) wm.focus(seat.id);
}));
addEventListener('beforeunload', (event) => [...seats.values()].some(dirty) && event.preventDefault());

const FIELD = 'min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1 text-fg outline-none';
const CANCEL = 'self-start rounded-md border border-line px-3 py-1 text-fg';
const Choose = ({ path, files, kinds, multiple, done }) => h('form', {
  className: 'order-first flex gap-2 border-b border-line bg-surface p-3 text-[13px]',
  onSubmit: (event) => {
    event.preventDefault();
    done(new FormData(event.target).getAll('path'));
  },
}, files?.length === 0 ? h('p', { className: 'flex-1 self-center' }, `There is no ${kinds.replaceAll(',', ' ')} file in ${HOME}.`) : files
  ? h('select', { name: 'path', 'aria-label': `Files in ${HOME}`, size: 8, multiple, autoFocus: true, className: FIELD, onDoubleClick: ({ currentTarget }) => currentTarget.form.requestSubmit() }, files.map((file) => h('option', { key: file, value: file }, file.slice(HOME.length + 1))))
  : h('input', { name: 'path', 'aria-label': 'Save as', defaultValue: path, autoFocus: true, className: FIELD }),
files?.length !== 0 && h('button', { type: 'submit', className: 'self-start rounded-md bg-accent px-3 py-1 text-bg' }, files ? 'Open' : 'Save'),
h('button', { type: 'button', className: CANCEL, onClick: () => done([]) }, 'Cancel'));

const frameFor = (seat) => {
  const frame = Object.assign(document.createElement('iframe'), { title: APPS[seat.app].title, allow: 'fullscreen; clipboard-read; clipboard-write', className: 'min-h-0 w-full flex-1 border-0' });
  frame.addEventListener('load', () => frame.getAttribute('src') && prepare(seat));
  return frame;
};

const resume = (seat) => {
  seat.thaw?.();
  seat.thaw = undefined;
  if (wm.focused() === seat.id) enter(seat);
  reload(seat).catch(say);
  tellWorker({ check: seat.app }).catch(say);
};

let openings = 0;
const Craft = ({ seat }) => {
  const { title } = APPS[seat.app];
  const [note, setNote] = useState(seat.ready ? undefined : `Starting ${title}`);
  const [progress, setProgress] = useState({ total: 0, loaded: 0 });
  const [choice, setChoice] = useState();
  const [slow, setSlow] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    judged().then((software) => setSlow(software && !hushed));
  }, []);

  useLayoutEffect(() => {
    const { opened } = seat;
    const home = box.current;
    seat.frame ??= frameFor(seat);
    home[seat.frame.isConnected ? 'moveBefore' : 'insertBefore'](seat.frame, home.firstChild);
    return () => {
      if (seat.frame.parentElement !== home) return;
      if (seat.opened !== opened) lot().moveBefore(seat.frame, null);
      else if (parked.get(seat.app) === seat) park(seat);
    };
  }, []);

  useEffect(() => {
    const { id, opened } = seat;
    const channel = new BroadcastChannel('craft');
    channel.onmessage = ({ data: { app, total, loaded = 0 } }) => app === seat.app && setProgress((now) => ({ total: total ?? now.total, loaded: total === undefined ? now.loaded + loaded : 0 }));
    Object.assign(seat, {
      show: () => setNote(),
      tell: (text, amount) => {
        setNote(text);
        setProgress(amount);
      },
      ask: (choice) => new Promise((resolve) => {
        const done = (chosen) => {
          seat.cancel = undefined;
          setChoice();
          resolve(chosen);
        };
        seat.cancel = () => done([]);
        setChoice({ ...choice, done: (chosen) => {
          done(chosen);
          enter(seat);
        } });
      }),
    });
    if (seat.frame.getAttribute('src')) resume(seat);
    else served().then(() => (seat.frame.src = craftUrl(`${seat.app}/${APPS[seat.app].query ?? '?host=parent&save=managed'}`).href), (error) => setNote(`${title} did not start: ${error.message}`));
    return () => {
      channel.close();
      if (seats.get(id) === seat && seat.opened === opened) seats.delete(id);
    };
  }, []);

  return h('div', { ref: box, className: 'absolute inset-0 flex flex-col bg-bg' },
    note && h('div', { className: 'absolute inset-0 grid place-content-center gap-3 bg-bg text-center text-[13px] text-muted' }, note, progress.total > 0 && h('progress', { max: progress.total, value: progress.loaded }),
      seat.stop && h('button', { type: 'button', className: CANCEL, onClick: () => seat.stop.abort() }, 'Cancel')),
    choice && h(Choose, choice),
    slow && h('p', { className: 'flex items-center gap-3 border-t border-line bg-surface px-3 py-1 text-[12px] text-fg' }, h('span', { className: 'min-w-0 flex-1' }, SLOW),
      h('button', { type: 'button', 'aria-label': 'Dismiss', className: 'px-1 text-muted', onClick: () => {
        hushed = true;
        setSlow(false);
      } }, '\u00d7')));
};

const close = (seat) => {
  if (!dirty(seat)) {
    seat.cancel?.();
    seat.frame?.blur();
    keepAlive(seat);
    seats.delete(seat.id);
    return true;
  }
  KW.ui.ask({ title: `Close ${seat.path ? nameOf(seat.path) : APPS[seat.app].title}?`, msg: 'Changes that are not saved will be lost.', ok: 'Close', danger: true }).then((sure) => {
    if (!sure) return;
    Object.assign(seat, { edited: false, unsaved: false, discarded: true });
    wm.close(seat.id);
  });
  return false;
};

export const openCraft = (app, path) => {
  lasting ??= navigator.storage?.persist?.();
  hideDisplay();
  const own = [...seats.values()].filter((seat) => seat.app === app);
  const open = path ? own.find((seat) => seat.path === path) ?? own.find((seat) => !seat.path && !dirty(seat)) : own.at(-1);
  if (open) {
    wm.focus(open.id);
    if (!path) return;
    if (open.path) return reload(open).catch(say);
    open.path = path;
    if (open.ready) load(open).catch(say);
    return;
  }
  const number = Array.from({ length: own.length + 1 }, (_, at) => at + 1).find((at) => !seats.has(`${idOf(app)}-${at}`));
  const id = `${idOf(app)}-${number}`;
  const held = parked.get(app);
  const kept = held && (!held.path || held.path === path) ? held : undefined;
  if (kept) parked.delete(app);
  else discard(app);
  const seat = kept ? Object.assign(kept, { id, opened: ++openings }, path && !kept.path && { path, stamp: undefined, folder: folderOf(path) })
    : { id, opened: ++openings, app, path, files: new Map(), folder: HOME, reading: path && read(path), ready: false, edited: false, unsaved: false, saving: Promise.resolve() };
  seats.set(id, seat);
  wm.open({ id, meta: metaOf(app), dockId: `dock-${idOf(app)}`, ...SIZE, content: h(Craft, { key: seat.opened, seat }), onClose: () => close(seat), onFocus: () => {
    if (!seat.frame || seat.frame.parentElement === yard) return;
    if (seat.ready) enter(seat);
    reload(seat).catch(say);
  }, onBlur: () => seat.frame?.blur() });
  entitle(seat);
};

new BroadcastChannel('craft').addEventListener('message', ({ data: { app, updated } }) => {
  if (!updated) return;
  discard(app);
  for (const seat of seats.values()) if (seat.app === app) seat.stale = true;
});

export const idOf = (app) => `craft-${app}`;
export const metaOf = (app) => ({ id: idOf(app), title: APPS[app].title, glyph: { src: craftUrl(`icons/${app}.png`).href }, colors: APPS[app].colors });

import { createElement as h, useEffect, useRef, useState } from 'react';
import { hideDisplay } from 'unkernel-page/display.ts';
import { KW } from 'unkernel-page/kw.ts';
import { wm } from 'unkernel-page/wm.ts';
import { APPS, appFor } from './apps.js';
import { bridge } from './bridge.js';
import { accepts, list, read, stampOf, write } from './files.js';

const HOME = '/workspace';
const SIZE = { w: 1080, h: 720, minW: 420, minH: 300 };
const seats = new Map();

export const craftUrl = (path) => new URL(`${import.meta.env.BASE_URL}craft/${path}`, location.href);

const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);
const folderOf = (path) => path.slice(0, path.lastIndexOf('/'));
const say = (error) => KW.ui.toast(error.message);

let serving;
const served = () => (serving ??= (async () => {
  const registration = await navigator.serviceWorker.register(craftUrl('worker.js'));
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  if (worker.state !== 'activated') await new Promise((resolve) => worker.addEventListener('statechange', () => worker.state === 'activated' && resolve()));
})());

const post = (seat, type, fields, transfer = []) => (seat.bridge ? seat.bridge[type]?.(fields) : seat.frame.contentWindow.postMessage({ type: `${seat.app}:${type}`, ...fields }, location.origin, transfer));

const entitle = (seat) => {
  const { title } = APPS[seat.app];
  wm.update(seat.id, { title: seat.path ? `${seat.dirty ? '\u2022 ' : ''}${nameOf(seat.path)} \u2013 ${title}` : title });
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
  const known = seat.files.get(name);
  const unsure = known && (!known.path || (opened && known.path !== path));
  seat.files.set(name, unsure ? {} : { path, stamp });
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
  Object.assign(seat, { dirty: false, reading: undefined });
  keep(seat, name, seat.path, stamp, true);
  if (APPS[seat.app].linked) await bringLinked(seat, bytes);
  post(seat, 'open', { name, bytes }, [bytes.buffer]);
};

const reload = async (seat) => {
  if (seat.ready && seat.path && !seat.dirty && await stampOf(seat.path) !== seat.stamp) await load(seat);
};

const store = async (path, bytes, stamp) => {
  if (!path) return undefined;
  const kept = await write(path, bytes, stamp);
  if (kept) return kept;
  const sure = await KW.ui.ask({ title: `Replace ${nameOf(path)}?`, msg: stamp ? 'Another program changed this file after it was opened here.' : `${path} exists already.`, ok: 'Replace', danger: true });
  return sure ? write(path, bytes) : undefined;
};

const save = async (seat, { name, bytes, id, saveAs, export: copy }) => {
  const known = saveAs || copy ? undefined : seat.files.get(name);
  const own = known?.path !== undefined;
  const [path] = own ? [known.path] : await seat.ask({ path: `${seat.folder}/${name}` });
  const stamp = await store(path, new Uint8Array(bytes), own ? known.stamp : '');
  const adopted = !copy && (own || saveAs || copy === false || appFor(name) === seat.app);
  if (adopted && stamp) keep(seat, name, path, stamp);
  if (adopted && !stamp) receive.dirty(seat, { dirty: true });
  if (!stamp) return;
  if (id !== undefined || !copy) post(seat, 'saved', { id });
  if (!own) KW.ui.toast(`Saved ${path}`);
};

const pick = async (seat, input) => {
  const { DataTransfer, Event } = seat.frame.contentWindow;
  const chosen = new DataTransfer();
  try {
    const paths = await seat.ask({ files: (await list(HOME)).filter((path) => accepts(input, path)), multiple: input.multiple });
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
  const { click } = page.HTMLInputElement.prototype;
  page.HTMLInputElement.prototype.click = function () {
    if (this.type !== 'file' || this.webkitdirectory) return click.call(this);
    pick(seat, this);
  };
  const { saves } = APPS[seat.app];
  if (saves) seat.bridge = bridge(page, saves, (type, message) => receive[type](seat, message));
};

const receive = {
  ready(seat, { version }) {
    seat.ready = true;
    post(seat, 'host', { version, export: true });
    if (wm.focused() === seat.id) enter(seat);
    (seat.path ? load(seat) : Promise.resolve()).catch(say).then(seat.show);
  },
  dirty(seat, { dirty }) {
    if (seat.dirty === dirty) return;
    seat.dirty = dirty;
    entitle(seat);
  },
  save(seat, message) {
    seat.saving = seat.saving.then(() => save(seat, message)).catch(say);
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

const FIELD = 'min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1 text-fg outline-none';
const Choose = ({ path, files, multiple, done }) => h('form', {
  className: 'order-first flex gap-2 border-b border-line bg-surface p-3 text-[13px]',
  onSubmit: (event) => {
    event.preventDefault();
    done(new FormData(event.target).getAll('path'));
  },
}, files
  ? h('select', { name: 'path', 'aria-label': `Files in ${HOME}`, size: 8, multiple, autoFocus: true, className: FIELD, onDoubleClick: ({ currentTarget }) => currentTarget.form.requestSubmit() }, files.map((file) => h('option', { key: file, value: file }, file.slice(HOME.length + 1))))
  : h('input', { name: 'path', 'aria-label': 'Save as', defaultValue: path, autoFocus: true, className: FIELD }),
h('button', { type: 'submit', className: 'self-start rounded-md bg-accent px-3 py-1 text-bg' }, files ? 'Open' : 'Save'),
h('button', { type: 'button', className: 'self-start rounded-md border border-line px-3 py-1 text-fg', onClick: () => done([]) }, 'Cancel'));

const Craft = ({ seat }) => {
  const { title } = APPS[seat.app];
  const [src, setSrc] = useState();
  const [note, setNote] = useState(`Starting ${title}`);
  const [progress, setProgress] = useState({ total: 0, loaded: 0 });
  const [choice, setChoice] = useState();
  const frame = useRef(null);

  useEffect(() => {
    const channel = new BroadcastChannel('craft');
    channel.onmessage = ({ data: { app, total, loaded = 0 } }) => app === seat.app && setProgress((now) => ({ total: total ?? now.total, loaded: total === undefined ? now.loaded + loaded : 0 }));
    Object.assign(seat, {
      frame: frame.current,
      show: () => setNote(),
      ask: (choice) => new Promise((resolve) => setChoice({ ...choice, done: (chosen) => {
        setChoice();
        enter(seat);
        resolve(chosen);
      } })),
    });
    served().then(() => setSrc(craftUrl(`${seat.app}/${APPS[seat.app].query ?? '?host=parent&save=managed'}`).href), (error) => setNote(`${title} did not start: ${error.message}`));
    return () => {
      channel.close();
      seats.delete(seat.id);
    };
  }, []);

  return h('div', { className: 'absolute inset-0 flex flex-col bg-bg' },
    h('iframe', { ref: frame, src, title, onLoad: () => src && prepare(seat), allow: 'fullscreen; clipboard-read; clipboard-write', className: 'min-h-0 w-full flex-1 border-0' }),
    note && h('div', { className: 'absolute inset-0 grid place-content-center gap-3 bg-bg text-center text-[13px] text-muted' }, note, progress.total > 0 && h('progress', { max: progress.total, value: progress.loaded })),
    choice && h(Choose, choice));
};

const close = (seat) => {
  if (!seat.dirty) return true;
  KW.ui.ask({ title: `Close ${seat.path ? nameOf(seat.path) : APPS[seat.app].title}?`, msg: 'Changes that are not saved will be lost.', ok: 'Close', danger: true }).then((sure) => {
    if (!sure) return;
    seat.dirty = false;
    wm.close(seat.id);
  });
  return false;
};

export const openCraft = (app, path) => {
  hideDisplay();
  const own = [...seats.values()].filter((seat) => seat.app === app);
  const open = path ? own.find((seat) => seat.path === path) ?? own.find((seat) => !seat.path && !seat.dirty) : own.at(-1);
  if (open) {
    wm.focus(open.id);
    if (!path) return;
    if (open.path) return reload(open).catch(say);
    open.path = path;
    if (open.ready) load(open).catch(say);
    return;
  }
  const number = Array.from({ length: own.length + 1 }, (_, at) => at + 1).find((at) => !seats.has(`${idOf(app)}-${at}`));
  const seat = { id: `${idOf(app)}-${number}`, app, path, files: new Map(), folder: HOME, reading: path && read(path), ready: false, dirty: false, saving: Promise.resolve() };
  seats.set(seat.id, seat);
  wm.open({ id: seat.id, meta: metaOf(app), dockId: `dock-${idOf(app)}`, ...SIZE, content: h(Craft, { seat }), onClose: () => close(seat), onFocus: () => {
    if (seat.ready) enter(seat);
    reload(seat).catch(say);
  }, onBlur: () => seat.frame?.blur() });
  entitle(seat);
};

export const idOf = (app) => `craft-${app}`;
export const metaOf = (app) => ({ id: idOf(app), title: APPS[app].title, glyph: { src: craftUrl(`icons/${app}.png`).href }, colors: APPS[app].colors });

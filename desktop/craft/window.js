import { createElement as h, useEffect, useRef, useState } from 'react';
import { hideDisplay } from 'unkernel-page/display.ts';
import { KW } from 'unkernel-page/kw.ts';
import { wm } from 'unkernel-page/wm.ts';
import { APPS, appFor } from './apps.js';
import { bridge } from './bridge.js';
import { read, stampOf, write } from './files.js';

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

const load = async (seat) => {
  const { bytes, stamp } = await (seat.reading ?? read(seat.path));
  Object.assign(seat, { stamp, name: nameOf(seat.path), dirty: false, reading: undefined });
  entitle(seat);
  post(seat, 'open', { name: seat.name, bytes }, [bytes.buffer]);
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
  const own = seat.path !== undefined && name === seat.name && !saveAs && !copy;
  const path = own ? seat.path : await seat.choose(`${seat.path ? folderOf(seat.path) : HOME}/${name}`);
  const stamp = await store(path, new Uint8Array(bytes), own ? seat.stamp : '');
  if (!copy && (own || saveAs || copy === false || appFor(name) === seat.app)) Object.assign(seat, stamp ? { path, name, stamp } : { dirty: true });
  entitle(seat);
  if (!stamp) return;
  if (id !== undefined || !copy) post(seat, 'saved', { id });
  if (!own) KW.ui.toast(`Saved ${path}`);
};

const receive = {
  ready(seat, { version }) {
    seat.ready = true;
    post(seat, 'host', { version, export: true });
    if (wm.focused() === seat.id) seat.frame.focus();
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

const Choose = ({ path, done }) => h('form', {
  className: 'absolute inset-x-0 top-0 flex gap-2 border-b border-line bg-surface p-3 text-[13px]',
  onSubmit: (event) => {
    event.preventDefault();
    done(new FormData(event.target).get('path'));
  },
}, h('input', { name: 'path', 'aria-label': 'Save as', defaultValue: path, autoFocus: true, className: 'min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1 text-fg outline-none' }),
h('button', { type: 'submit', className: 'rounded-md bg-accent px-3 py-1 text-bg' }, 'Save'),
h('button', { type: 'button', className: 'rounded-md border border-line px-3 py-1 text-fg', onClick: () => done() }, 'Cancel'));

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
      choose: (path) => new Promise((resolve) => setChoice({ path, done: (chosen) => {
        setChoice();
        resolve(chosen);
      } })),
    });
    served().then(() => setSrc(craftUrl(`${seat.app}/${APPS[seat.app].query ?? '?host=parent&save=managed'}`).href), (error) => setNote(`${title} did not start: ${error.message}`));
    return () => {
      channel.close();
      seats.delete(seat.id);
    };
  }, []);

  return h('div', { className: 'absolute inset-0 bg-bg' },
    h('iframe', { ref: frame, src, title, onLoad: () => src && APPS[seat.app].saves && (seat.bridge = bridge(frame.current.contentWindow, APPS[seat.app].saves, (type, message) => receive[type](seat, message))), allow: 'fullscreen; clipboard-read; clipboard-write', className: 'absolute inset-0 h-full w-full border-0' }),
    note && h('div', { className: 'absolute inset-0 grid place-content-center gap-3 bg-bg text-center text-[13px] text-muted' }, note, progress.total > 0 && h('progress', { max: progress.total, value: progress.loaded })),
    choice && h(Choose, choice));
};

const close = (seat) => {
  if (!seat.dirty) return true;
  KW.ui.ask({ title: `Close ${seat.name ?? APPS[seat.app].title}?`, msg: 'Changes that are not saved will be lost.', ok: 'Close', danger: true }).then((sure) => {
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
  const seat = { id: `${idOf(app)}-${number}`, app, path, reading: path && read(path), ready: false, dirty: false, saving: Promise.resolve() };
  seats.set(seat.id, seat);
  wm.open({ id: seat.id, meta: metaOf(app), dockId: `dock-${idOf(app)}`, ...SIZE, content: h(Craft, { seat }), onClose: () => close(seat), onFocus: () => {
    seat.frame?.focus();
    reload(seat).catch(say);
  }, onBlur: () => seat.frame?.blur() });
  entitle(seat);
};

export const idOf = (app) => `craft-${app}`;
export const metaOf = (app) => ({ id: idOf(app), title: APPS[app].title, glyph: { src: craftUrl(`icons/${app}.png`).href }, colors: APPS[app].colors });

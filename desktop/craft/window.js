import { createElement as h, useEffect, useRef, useState } from 'react';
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
const seats = new Map();

export const craftUrl = (path) => new URL(`${import.meta.env.BASE_URL}craft/${path}`, location.href);

const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);
const folderOf = (path) => path.slice(0, path.lastIndexOf('/'));
const endingOf = (path) => /\.([^./]+)$/.exec(path.toLowerCase())?.[1] ?? '';
const savedAs = ({ app }, name) => (CONVERTS[app]?.[endingOf(name)] ? `${name.slice(0, name.lastIndexOf('.'))}.${CONVERTS[app].native}` : name);
const say = (error) => KW.ui.toast(error.message);
const download = ({ name, bytes }) => Object.assign(document.createElement('a'), { download: name, href: URL.createObjectURL(new Blob([bytes])) }).click();

let serving;
const served = () => (serving ??= (async () => {
  const registration = await navigator.serviceWorker.register(craftUrl('worker.js'));
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  if (worker.state !== 'activated') await new Promise((resolve) => worker.addEventListener('statechange', () => worker.state === 'activated' && resolve()));
})());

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
      tell: (text, amount) => {
        setNote(text);
        setProgress(amount);
      },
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
    note && h('div', { className: 'absolute inset-0 grid place-content-center gap-3 bg-bg text-center text-[13px] text-muted' }, note, progress.total > 0 && h('progress', { max: progress.total, value: progress.loaded }),
      seat.stop && h('button', { type: 'button', className: CANCEL, onClick: () => seat.stop.abort() }, 'Cancel')),
    choice && h(Choose, choice));
};

const close = (seat) => {
  if (!dirty(seat)) return true;
  KW.ui.ask({ title: `Close ${seat.path ? nameOf(seat.path) : APPS[seat.app].title}?`, msg: 'Changes that are not saved will be lost.', ok: 'Close', danger: true }).then((sure) => {
    if (!sure) return;
    Object.assign(seat, { edited: false, unsaved: false });
    wm.close(seat.id);
  });
  return false;
};

export const openCraft = (app, path) => {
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
  const seat = { id: `${idOf(app)}-${number}`, app, path, files: new Map(), folder: HOME, reading: path && read(path), ready: false, edited: false, unsaved: false, saving: Promise.resolve() };
  seats.set(seat.id, seat);
  wm.open({ id: seat.id, meta: metaOf(app), dockId: `dock-${idOf(app)}`, ...SIZE, content: h(Craft, { seat }), onClose: () => close(seat), onFocus: () => {
    if (seat.ready) enter(seat);
    reload(seat).catch(say);
  }, onBlur: () => seat.frame?.blur() });
  entitle(seat);
};

export const idOf = (app) => `craft-${app}`;
export const metaOf = (app) => ({ id: idOf(app), title: APPS[app].title, glyph: { src: craftUrl(`icons/${app}.png`).href }, colors: APPS[app].colors });

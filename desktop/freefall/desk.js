import { APPS } from 'unkernel-page/apps/index.ts';
import { waylandApp } from 'unkernel-page/appwindows.ts';
import { KW } from 'unkernel-page/kw.ts';
import { texts } from 'unkernel-page/wayland.ts';
import { isVisible, wm, wm$ } from 'unkernel-page/wm.ts';
import { EVDEV } from 'wland/engine';

const EDGE = 1280;
const QUALITY = 0.8;
const BACK = '#1f2430';
const TITLE = { height: 24, back: '#dfe3ea', text: '#1f2430', font: '13px sans-serif' };
const POPUP = 4;
const BUTTONS = { left: 0x110, right: 0x111, middle: 0x112 };
const NOTCH = 120;
const STEPS = 12;
const STEP_MS = 16;
const TAKEN_MS = 250;
const POINTER = 7001;
const WINDOW = 'section[id^="win-wl-"]';
const OPEN_MS = 25_000;
const SAME_MS = 3000;
const SPARE_KEY = /key <I([2-7]\d\d)>\s*\{[^}]*\};/g;
const MAX_LENT = 400;
const KEYS = {
  enter: 'Enter', return: 'Enter', ret: 'Enter', tab: 'Tab', space: 'Space', spacebar: 'Space', escape: 'Escape', esc: 'Escape',
  delete: 'Backspace', backspace: 'Backspace', bksp: 'Backspace', forwarddelete: 'Delete', del: 'Delete', insert: 'Insert', capslock: 'CapsLock',
  home: 'Home', end: 'End', pageup: 'PageUp', page_up: 'PageUp', pgup: 'PageUp', pagedown: 'PageDown', page_down: 'PageDown', pgdn: 'PageDown',
  left: 'ArrowLeft', arrowleft: 'ArrowLeft', right: 'ArrowRight', arrowright: 'ArrowRight', up: 'ArrowUp', arrowup: 'ArrowUp', down: 'ArrowDown', arrowdown: 'ArrowDown',
  shift: 'ShiftLeft', rightshift: 'ShiftRight', control: 'ControlLeft', ctrl: 'ControlLeft', ctl: 'ControlLeft', rightcontrol: 'ControlRight', rightctrl: 'ControlRight',
  alt: 'AltLeft', option: 'AltLeft', opt: 'AltLeft', rightalt: 'AltRight', rightoption: 'AltRight',
  cmd: 'MetaLeft', command: 'MetaLeft', meta: 'MetaLeft', super: 'MetaLeft', win: 'MetaLeft', rightcmd: 'MetaRight', rightwin: 'MetaRight',
  minus: 'Minus', equal: 'Equal', equals: 'Equal', comma: 'Comma', period: 'Period', slash: 'Slash', backslash: 'Backslash', semicolon: 'Semicolon', quote: 'Quote', backtick: 'Backquote', grave: 'Backquote',
};

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => performance.now();
const keyOf = ({ conn, surface }) => `c${conn}s${surface}`;
const rootOf = ({ conn, root }) => `c${conn}s${root}`;

export const createDesk = () => {
  const paper = new OffscreenCanvas(1, 1);
  const pen = paper.getContext('2d', { alpha: false });
  const down = { keys: new Map(), buttons: new Set() };
  let order = [];
  let scale = 1;
  let over = null;
  let typing = null;
  let lent = { text: null, codes: new Map() };

  const wland = () => KW.wayland?.wland();
  const area = () => (KW.wayland.container() ?? document.body).getBoundingClientRect();

  const stack = () => {
    const windows = new Map((wland()?.view.windows() ?? []).filter(({ key }) => wm.get(`wl-${key}`) && isVisible(wm.get(`wl-${key}`))).map((window) => [window.key, window]));
    const known = order.filter((key) => windows.has(key));
    order = [...known, ...wm$.get().order.map((id) => id.slice('wl-'.length)).filter((key) => windows.has(key) && !known.includes(key))];
    return order.map((key) => windows.get(key));
  };
  const raise = (key) => {
    order = [...order.filter((other) => other !== key), key];
  };

  const layers = () => stack().flatMap(({ element, title, decorated }) => {
    const box = element.getBoundingClientRect();
    const canvases = [...element.querySelectorAll('canvas[data-wland]')].filter((canvas) => canvas.width > 0 && canvas.checkVisibility()).sort((one, other) => one.style.zIndex - other.style.zIndex);
    return [
      ...(decorated ? [{ title, box: { left: box.left, top: box.top - TITLE.height, width: box.width, height: TITLE.height } }] : []),
      ...canvases.map((canvas) => ({ title, canvas, box: canvas.getBoundingClientRect(), ...wland().view.surfaceOf(canvas) })),
    ];
  });
  const lying = (drawn) => {
    const { left, top } = area();
    return drawn.map(({ title, canvas, box, surface, root, role }) => ({ x: (box.left - left) * scale, y: (box.top - top) * scale, w: box.width * scale, h: box.height * scale, width: box.width, height: box.height, ...(canvas && (role === POPUP ? { popup: true } : surface === root && { title })) }));
  };

  const shot = async () => {
    const { left, top, width, height } = area();
    scale = Math.min(1, EDGE / Math.max(width, height));
    paper.width = Math.max(1, Math.round(width * scale));
    paper.height = Math.max(1, Math.round(height * scale));
    pen.fillStyle = BACK;
    pen.fillRect(0, 0, paper.width, paper.height);
    pen.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    const drawn = layers();
    for (const { title, canvas, box, conn, surface } of drawn) {
      if (!canvas) {
        pen.fillStyle = TITLE.back;
        pen.fillRect(box.left, box.top, box.width, box.height);
        pen.fillStyle = TITLE.text;
        pen.font = TITLE.font;
        pen.fillText(title, box.left + 8, box.top + TITLE.height - 8, box.width - 16);
        continue;
      }
      if (canvas.getContext('2d') === null) wland().view.readPixels(conn, surface);
      pen.drawImage(canvas, box.left, box.top, box.width, box.height);
    }
    const picture = await paper.convertToBlob({ type: 'image/jpeg', quality: QUALITY });
    return { bytes: new Uint8Array(await picture.arrayBuffer()), scale, size: [paper.width, paper.height] };
  };

  let pointed = [0, 0];
  const onPage = ([x, y]) => {
    const { left, top } = area();
    return { x: left + x / scale, y: top + y / scale };
  };
  const under = ({ x, y }) => {
    stack();
    const found = document.elementsFromPoint(x, y).map((element) => wland()?.view.surfaceOf(element)).filter(Boolean);
    return found.reduce((best, each) => (best && order.indexOf(rootOf(best)) >= order.indexOf(rootOf(each)) ? best : each), null);
  };
  const inside = ({ conn, surface }, { x, y }) => {
    const { left, top } = wland().view.canvas(conn, surface).getBoundingClientRect();
    return [x - left, y - top];
  };
  const goTo = (at) => {
    const { engine } = wland() ?? {};
    const target = down.buttons.size > 0 && over ? over : under(at);
    if (over && (!target || keyOf(target) !== keyOf(over))) engine.pointerLeave(over.conn);
    if (target && (!over || keyOf(target) !== keyOf(over))) engine.pointerEnter(target.conn, target.surface, ...inside(target, at));
    if (target) engine.pointerMotion(target.conn, now(), ...inside(target, at));
    over = target;
    return target;
  };
  const button = (name, pressed) => {
    down.buttons[pressed ? 'add' : 'delete'](name);
    if (over) wland().engine.pointerButton(over.conn, now(), BUTTONS[name], pressed);
  };

  const keyboard = () => {
    const { engine, input, view } = wland() ?? {};
    if (!typing || !view?.window(typing.conn, typing.surface)) typing = stack().at(-1);
    if (!typing) throw new Error('no_target_app');
    if (!input.focused(typing.conn, typing.surface)) engine.keyboardEnter(typing.conn, typing.surface);
    return typing.conn;
  };
  const giveBack = (conn) => {
    const users = wland().windows().find((window) => window.focused && window.conn === conn);
    if (users && users.surface !== typing?.surface) wland().engine.keyboardEnter(conn, users.surface);
  };
  const lend = (names) => {
    const { engine } = wland();
    const { text, key } = engine.keymap();
    const wanted = names.filter((name) => [...name].length === 1 && !key(name, false));
    if (text === lent.text && wanted.every((letter) => lent.codes.has(letter))) return;
    const letters = [...new Set([...lent.codes.keys(), ...wanted])].slice(-MAX_LENT).values();
    lent = { codes: new Map() };
    lent.text = text.replace(SPARE_KEY, (line, code) => {
      const { value: letter, done } = letters.next();
      if (done) return line;
      lent.codes.set(letter, code - 8);
      return `key <I${code}> { [ U${letter.codePointAt(0).toString(16).padStart(4, '0')} ] };`;
    });
    engine.setKeymap(lent.text);
  };
  const strokesOf = (name) => {
    const keymap = wland().engine.keymap();
    if (KEYS[name] ?? /^f\d+$/.test(name)) return [EVDEV[KEYS[name] ?? name.toUpperCase()]];
    const key = keymap.key(name, false);
    if (!key) return lent.codes.has(name) ? [lent.codes.get(name)] : undefined;
    return [...(key.level & 1 ? [EVDEV.ShiftLeft] : []), ...(key.level & 2 ? [keymap.level3] : []), key.code];
  };
  const strike = (conn, codes) => {
    for (const code of codes) wland().engine.key(conn, now(), code, true);
    for (const code of codes.toReversed()) wland().engine.key(conn, now(), code, false);
  };
  const codesOf = (names) => {
    lend(names);
    return names.flatMap((name) => {
      const codes = strokesOf(name);
      if (!codes) throw new Error(`bad_command: there is no key ${name}`);
      return codes;
    });
  };
  const typed = (work) => {
    const conn = keyboard();
    work(conn);
    giveBack(conn);
  };

  const use = ({ key, conn, surface }) => {
    wm.focus(`wl-${key}`);
    raise(key);
    typing = { conn, surface };
  };
  const opener = (...words) => KW.vm.exec('bash', ['-lc', '/opt/thebird/freefall/open "$@"', 'open', ...words], { user: 'user' });

  const act = {
    none: () => 'noop',
    wait: ({ ms }) => pause(ms),
    move: ({ at }) => void goTo(onPage((pointed = at))),
    async click({ at, button: name, times }) {
      pointed = at;
      const target = goTo(onPage(at));
      if (!target) return;
      if (target.role !== POPUP) for (const canvas of KW.wayland.popupKeys().map((key) => document.querySelector(`canvas[data-wland="${key}"]`))) {
        const popup = wland().view.surfaceOf(canvas);
        if (popup) wland().engine.popupDismiss(popup.conn, popup.surface);
      }
      raise(rootOf(target));
      typing = { conn: target.conn, surface: target.root };
      const conn = keyboard();
      await pause(STEP_MS);
      for (let time = 0; time < times; time += 1) {
        button(name, true);
        button(name, false);
      }
      giveBack(conn);
    },
    async drag({ at, to }) {
      pointed = to;
      const [from, until] = [onPage(at), onPage(to)];
      const target = under(from);
      const element = target ? wland().view.canvas(target.conn, target.surface) : document.elementsFromPoint(from.x, from.y).find((each) => each.closest(WINDOW));
      if (!element) return;
      const key = target ? rootOf(target) : element.closest(WINDOW).id.slice('win-wl-'.length);
      if (over) wland().engine.pointerLeave(over.conn);
      over = null;
      const front = wm.focused();
      const point = (type, buttons, { x: clientX, y: clientY }) => element.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: POINTER, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons, clientX, clientY }));
      wm.focus(`wl-${key}`);
      raise(key);
      point('pointerover', 0, from);
      point('pointermove', 0, from);
      point('pointerdown', 1, from);
      for (let step = 1; step <= STEPS; step += 1) {
        await pause(STEP_MS);
        point('pointermove', 1, { x: from.x + ((until.x - from.x) * step) / STEPS, y: from.y + ((until.y - from.y) * step) / STEPS });
      }
      await pause(TAKEN_MS);
      point('pointermove', 1, until);
      await pause(TAKEN_MS);
      point('pointerup', 0, until);
      point('pointerout', 0, until);
      if (front) wm.focus(front);
    },
    async scroll({ at, by }) {
      pointed = at;
      const target = goTo(onPage(at));
      if (!target) return;
      for (const [axis, distance] of [[0, by[1]], [1, by[0]]]) {
        const way = Math.sign(distance);
        for (let left = Math.ceil(Math.abs(distance) / NOTCH); left > 0; left -= 1) {
          wland().engine.pointerAxis(target.conn, now(), axis, way * NOTCH / 12, way * NOTCH);
          await pause(STEP_MS);
        }
      }
    },
    type: ({ text }) => typed((conn) => {
      const names = Array.from(text.replaceAll('\r', ''), (letter) => ({ '\n': 'enter', '\t': 'tab' })[letter] ?? letter);
      for (let at = 0; at < names.length; at += MAX_LENT) {
        const part = names.slice(at, at + MAX_LENT);
        lend(part);
        for (const name of part) strike(conn, strokesOf(name));
      }
    }),
    press: ({ keys }) => typed((conn) => strike(conn, codesOf(keys))),
    hold: ({ button: name, key }) => {
      if (name) return button(name, true);
      const codes = codesOf([key]);
      down.keys.set(key, codes);
      return typed((conn) => codes.forEach((code) => wland().engine.key(conn, now(), code, true)));
    },
    release: ({ button: name, key }) => {
      if (name) return button(name, false);
      for (const each of key === 'all' ? [...down.keys.keys()] : [key]) {
        typed((conn) => codesOf([each]).forEach((code) => wland().engine.key(conn, now(), code, false)));
        down.keys.delete(each);
      }
    },
    async open({ name }) {
      const wanted = name.toLowerCase();
      const windows = wland()?.view.windows() ?? [];
      const app = APPS.find(({ id, title, needs }) => needs?.wayland && [id, title.toLowerCase()].includes(wanted));
      const shown = windows.findLast((window) => (app && waylandApp(window.appId) === app) || [window.appId, window.title].some((text) => text.toLowerCase() === wanted));
      if (shown) {
        use(shown);
        return 'app';
      }
      const before = new Map(windows.map(({ key, title }) => [key, title]));
      const file = name.split('/').findLast(Boolean);
      let kind = 'app';
      if (app) await KW.openApp(app.id);
      else {
        const { exitCode, stdout } = await opener(name);
        if (exitCode !== 0) throw new Error('open_not_found');
        kind = stdout.trim();
      }
      for (const began = now(); now() - began < OPEN_MS; await pause(200)) {
        const again = ({ key, title }) => kind === 'folder' && title.includes(file) && (title !== before.get(key) || now() - began > SAME_MS);
        const opened = stack().findLast(({ key }) => !before.has(key)) ?? wland()?.view.windows().findLast(again);
        if (!opened) continue;
        use(opened);
        break;
      }
      return kind;
    },
  };

  const letGo = () => {
    if (!wland()) return;
    for (const name of down.buttons) button(name, false);
    if (down.keys.size > 0) act.release({ key: 'all' });
    if (over) wland().engine.pointerLeave(over.conn);
    over = null;
  };

  return {
    shot,
    letGo,
    pointed: () => pointed,
    surfaces: () => lying(layers()),
    async openable() {
      const { stdout } = await opener();
      return { how_to_open: 'open "..." with a name of programs or windows, a path of a file or folder, or a web address. It is the only way: this computer has no start menu, no search key and no taskbar.', programs: stdout.split('\n').filter(Boolean) };
    },
    windows: () => (wland()?.view.windows() ?? []).map(({ title }) => title),
    held: () => [...down.keys.keys(), ...[...down.buttons].map((name) => `mouse_${name}`)],
    field: () => (typing && texts.has(typing.conn) ? wland()?.view.window(typing.conn, typing.surface)?.title : undefined),
    async perform(step) {
      const done = await act[step.verb](step);
      if (step.verb === 'open') return { via: 'pid-events', open: done };
      return { via: done ?? 'pid-events' };
    },
    leave() {
      letGo();
      if (typing && wland()?.windows().every((window) => !window.focused || window.conn !== typing.conn)) wland().engine.keyboardLeave(typing.conn);
    },
  };
};

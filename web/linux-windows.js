import { saveDropped } from './dropped-files.js';
import { linuxMachine } from './linux-machine.js';

const DESKTOP_APP = 'org.freedesktop.Xwayland';
const START = 'Start the XFCE desktop';
const HERE = 'Show them here';
const ELSEWHERE = 'The windows are shown in another tab of this page. When you show them here, the programs in them close.';
const MAX_REASON = 400;
const EMPTY = 'No windows yet. A program with a window opens here when you start it in a terminal, for example foot, thunar or mousepad.';

const streamsOf = (screen) => {
  let arrived;
  let incoming;
  const connections = new ReadableStream({ start: (controller) => (arrived = controller) });
  return {
    connections,
    handlers: {
      screenOpened() {
        const readable = new ReadableStream({ start: (controller) => (incoming = controller) });
        arrived.enqueue({ readable, writable: new WritableStream({ write: (bytes) => screen.screenInput(bytes) }), close() {} });
      },
      screenBytes: (bytes) => incoming.enqueue(bytes),
      screenClosed: () => incoming.close(),
    },
  };
};

const showScreen = async (container, take, onWindowsChange) => {
  const machine = linuxMachine();
  const { screen } = machine;
  const [{ createStreamLink, createWland }, { detectLayout, layoutKeymap }] = await Promise.all([import('wland/client'), import('wland/keymaps')]);
  const { connections, handlers } = streamsOf(screen);
  machine.serveScreen(handlers);
  const { elsewhere, gpu } = await screen.showScreen({ take });
  if (elsewhere) return undefined;
  return createWland({
    container,
    link: createStreamLink(connections),
    keymap: layoutKeymap((await detectLayout()) ?? 'us'),
    buffers: {
      open: ({ id, size }) => screen.openBuffer({ id, size }),
      close: (token) => screen.closeBuffer(token),
      async readv(token, reads) {
        const parts = await screen.readBuffer(token, reads.map(({ offset, dst }) => [offset, dst.length]));
        reads.forEach(({ dst }, at) => dst.set(parts[at]));
      },
    },
    ...(gpu ? { gpu: { resolve: ({ resource, width, height, format, flags, offset }) => screen.picture({ resource, width, height, format, flags, offset }), release: (image) => image.close() } } : {}),
    dnd: { files: saveDropped },
    onWindowsChange,
  });
};

export const renderWindowsPanel = (doc) => {
  const root = doc.createElement('div');
  root.className = 'thebird-windows';
  const container = doc.createElement('div');
  const bar = doc.createElement('nav');
  const hint = doc.createElement('p');
  const start = doc.createElement('button');
  start.type = 'button';
  start.textContent = START;
  hint.append(EMPTY, start);
  root.append(container, bar, hint);
  const seen = new Set();
  let wland;

  const paint = () => {
    const windows = wland?.windows() ?? [];
    for (const window of windows) {
      if (window.appId !== DESKTOP_APP || seen.has(window.key)) continue;
      seen.add(window.key);
      window.setFullscreen(true);
    }
    hint.hidden = windows.length > 0;
    bar.hidden = windows.every(({ appId }) => appId === DESKTOP_APP);
    bar.replaceChildren(...windows.map((window) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = window.title || window.appId || 'window';
      button.dataset.active = String(window.focused);
      button.addEventListener('click', () => (window.focused ? window.minimize() : window.raise()));
      return button;
    }));
  };
  paint();

  const say = (text, label) => {
    hint.firstChild.replaceWith(text);
    start.textContent = label;
    paint();
  };

  const show = async (take) => {
    wland?.dispose();
    seen.clear();
    try {
      wland = await showScreen(container, take, paint);
      if (wland === undefined) say(ELSEWHERE, HERE);
      else say(EMPTY, START);
    } catch (error) {
      say(error.message, START);
    }
  };

  start.addEventListener('click', async () => {
    if (start.textContent === HERE) return show(true);
    start.disabled = true;
    start.textContent = 'Starting XFCE, which takes up to a minute';
    try {
      const { exitCode, output } = await linuxMachine().run(`desktop ${container.clientWidth}x${container.clientHeight}`);
      say(exitCode === 0 ? EMPTY : `XFCE did not start: ${output.slice(-MAX_REASON)}`, START);
    } catch (error) {
      say(error.message, START);
    }
    start.disabled = false;
    return undefined;
  });

  linuxMachine().serveScreen({
    screenMoved() {
      wland?.dispose();
      wland = undefined;
      say(ELSEWHERE, HERE);
    },
  });
  linuxMachine().watch('restarted', () => show(false));
  show(false);
  return root;
};

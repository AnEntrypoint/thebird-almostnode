import { linuxMachine } from './linux-machine.js';

const DESKTOP_APP = 'org.freedesktop.Xwayland';
const DROPS = '/workspace/Downloads';
const START = 'Start the XFCE desktop';
const MAX_REASON = 400;
const EMPTY = 'No windows yet. A program with a window opens here when you start it in a terminal, for example foot, thunar or mousepad.';

const base64 = async (file) => {
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return url.slice(url.indexOf(',') + 1);
};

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

const showScreen = async (container, onWindowsChange) => {
  const machine = linuxMachine();
  const { screen } = machine;
  const [{ createStreamLink, createWland }, { detectLayout, layoutKeymap }] = await Promise.all([import('wland/client'), import('wland/keymaps')]);
  const { connections, handlers } = streamsOf(screen);
  machine.serveScreen(handlers);
  const { gpu } = await screen.showScreen();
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
    dnd: {
      files: (files) => Promise.all(files.map(async (file) => {
        const path = `${DROPS}/${file.name}`;
        await machine.fsOp({ op: 'write', path, base64: await base64(file) });
        return path;
      })),
    },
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
    bar.hidden = windows.length === 0;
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

  const say = (text) => hint.firstChild.replaceWith(text);

  start.addEventListener('click', async () => {
    start.disabled = true;
    start.textContent = 'Starting XFCE, which takes up to a minute';
    try {
      const { exitCode, output } = await linuxMachine().run(`desktop ${container.clientWidth}x${container.clientHeight}`);
      say(exitCode === 0 ? EMPTY : `XFCE did not start: ${output.slice(-MAX_REASON)}`);
    } catch (error) {
      say(error.message);
    }
    start.disabled = false;
    start.textContent = START;
  });

  const show = async () => {
    wland?.dispose();
    wland = await showScreen(container, paint);
    paint();
  };
  show().catch((error) => say(error.message));
  linuxMachine().watch('restarted', () => show().catch((error) => say(error.message)));
  return root;
};

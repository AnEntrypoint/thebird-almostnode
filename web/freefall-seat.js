const NS = 'freefall-seat';
export const DESKTOP_FRAME = 'freefall-desktop';

const SEES_SCREEN = new Set(['observe', 'act', 'run_task']);
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const loopback = (origin) => {
  try {
    return LOOPBACK.has(new URL(origin).hostname);
  } catch {
    return false;
  }
};

export const seatedInDesktop = (target = globalThis) => target.name === DESKTOP_FRAME && Boolean(target.parent) && target.parent !== target;

export const createFreefallSeat = ({ brain: createBrain, target = globalThis }) => {
  const own = target.location.origin;
  const trusted = (origin) => origin === own || (loopback(origin) && loopback(own));
  const desktop = target.parent;
  let origin = null;
  let connected = false;
  let waiting = [];
  let looking = [];

  const post = (message) => desktop.postMessage({ ns: NS, ...message }, origin ?? '*');
  const settle = (error) => {
    for (const waiter of waiting.splice(0)) waiter(error);
  };
  const looked = () => {
    for (const done of looking.splice(0)) done();
  };
  const dropped = (reason) => {
    connected = false;
    looked();
    post({ kind: 'closed', reason: String(reason ?? '') });
  };

  const brain = createBrain({
    onMessage: (text) => {
      post({ kind: 'message', data: text });
      if (!connected && text.includes('"session.created"')) {
        connected = true;
        settle(null);
      }
    },
    onClosed: dropped,
    onStatus: (text) => post({ kind: 'status', text }),
  });

  const commands = {
    connect: async () => {
      connected = false;
      try {
        await brain.connect();
        post({ kind: 'open' });
      } catch (error) {
        dropped(error.message);
        settle(error);
      }
    },
    send: (message) => brain.receive(message.data),
    looked,
    disconnect: () => {
      connected = false;
      looked();
      brain.disconnect();
    },
    refused: (message) => settle(new Error(message.reason || 'the desktop refused Freefall')),
  };

  target.addEventListener('message', (event) => {
    const message = event.data;
    if (!message || message.ns !== NS || event.source !== desktop || !trusted(event.origin)) return;
    origin = event.origin;
    if (Object.hasOwn(commands, message.kind)) commands[message.kind](message);
  });
  desktop.postMessage({ ns: NS, kind: 'ready' }, '*');

  const connection = (signal) => new Promise((resolve, reject) => {
    if (connected) {
      resolve();
      return;
    }
    const abort = () => reject(new Error('stopped'));
    signal?.addEventListener('abort', abort, { once: true });
    waiting.push((error) => {
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    });
    post({ kind: 'wanted' });
  });

  const look = (signal) => new Promise((resolve) => {
    looking.push(resolve);
    signal?.addEventListener('abort', resolve, { once: true });
    post({ kind: 'look' });
  });

  return {
    offered: async () => 'page',
    configure: () => brain.configure(),
    call: async (op, args = {}, { signal } = {}) => {
      await connection(signal);
      if (SEES_SCREEN.has(op)) await look(signal);
      const stop = () => {
        brain.control('stop', {}).catch(() => {});
      };
      signal?.addEventListener('abort', stop, { once: true });
      try {
        return await brain.control(op, args, { signal });
      } finally {
        signal?.removeEventListener('abort', stop);
      }
    },
  };
};

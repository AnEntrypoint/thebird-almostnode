import { object } from 'gm-lib';

const SIGN = 'thebirdDesktop';
const CHANNEL = 'thebird-desktop';
const OPENED = { open: 'window.opened', focus: 'window.focused', close: 'window.closed' };
const LONG_FIELD = 200;

const brief = (spec) => Object.fromEntries(Object.entries(spec).map(([key, value]) => (typeof value === 'string' && value.length > LONG_FIELD ? [`${key}Chars`, value.length] : [key, value])));

const defaultPost = (message) => {
  if (globalThis.THEBIRD_EMBED) return;
  for (const target of new Set([globalThis.parent, globalThis.opener])) {
    if (target && target !== globalThis) target.postMessage(message, '*');
  }
  globalThis.__thebirdDesktopChannel?.postMessage(message);
};

export const createDesktopBridge = ({ post = defaultPost } = {}) => {
  const interfaces = new Map();
  const handlers = {};
  const send = (message) => post({ [SIGN]: 1, ...message });

  const register = (id, spec) => {
    const entry = { id, ...spec };
    const before = interfaces.get(id);
    if (before && JSON.stringify(before) === JSON.stringify(entry)) return;
    interfaces.set(id, entry);
    send({ type: before ? 'interface.updated' : 'interface.registered', interface: entry });
  };

  const unregister = (id) => {
    if (interfaces.delete(id)) send({ type: 'interface.removed', id });
  };

  const syncKind = (kind, next) => {
    for (const id of [...interfaces.keys()]) if (id.startsWith(kind + ':') && !next.has(id)) unregister(id);
    for (const [id, spec] of next) register(id, spec);
  };

  const notify = ({ title, body = '', level = 'info' }) => {
    if (!title) throw new Error('a notification needs a title');
    send({ type: 'notify', notification: { title: String(title), body: String(body), level, at: Date.now() } });
  };

  const filesChanged = (changes) => send({ type: 'files.changed', changes });

  const command = async (message) => {
    const { op, id } = message;
    if (op === 'list') return { interfaces: [...interfaces.values()] };
    const known = () => {
      if (!interfaces.has(id)) throw new Error('no interface ' + id + '; list shows the ids');
    };
    if (op === 'get') {
      known();
      return { interface: interfaces.get(id) };
    }
    if (op === 'notify') {
      notify(message);
      return { ok: true };
    }
    if (op === 'fs') {
      if (!handlers.fs) throw new Error('this page has no file system');
      return handlers.fs(message.request ?? {});
    }
    if (!OPENED[op]) throw new Error('unknown desktop op ' + op);
    if (typeof id !== 'string' || !id) throw new Error(op + ' needs the id of an interface');
    if (!handlers[op]) throw new Error('this page cannot ' + op + ' a window');
    known();
    const result = await handlers[op](id, message);
    send({ type: OPENED[op], id });
    return { ok: true, ...(result ?? {}) };
  };

  const listen = (target = globalThis) => {
    target.addEventListener('message', async (event) => {
      const message = event.data;
      if (!message || message[SIGN] !== 1 || !message.op) return;
      if (event.source !== target.parent && event.source !== target.opener) return;
      const reply = { [SIGN]: 1, type: 'reply', replyTo: message.replyTo ?? null };
      try {
        event.source.postMessage({ ...reply, ok: true, result: await command(message) }, '*');
      } catch (error) {
        event.source.postMessage({ ...reply, ok: false, error: String(error.message ?? error) }, '*');
      }
    });
    if (typeof BroadcastChannel === 'function') {
      globalThis.__thebirdDesktopChannel = new BroadcastChannel(CHANNEL);
      globalThis.__thebirdDesktopChannel.onmessage = async ({ data }) => {
        if (data?.[SIGN] === 1 && data.op) await command(data).catch(() => {});
      };
    }
  };

  const api = {
    register,
    unregister,
    syncKind,
    notify,
    filesChanged,
    command,
    listen,
    list: () => [...interfaces.values()],
    handle: (next) => Object.assign(handlers, next),
    tool() {
      return {
        name: 'thebird_desktop',
        description: 'Talk to the desktop that hosts this page. list returns the interfaces (panels, webservers, craft apps, terminals) the page has registered as desktop windows, each with its id, kind and title; a field longer than 200 characters, such as the html of a panel, is left out and shown as <field>Chars, its length. get {id} returns one interface in full, html included. open, focus and close {id} ask the page and the desktop to open, raise or close that interface; the terminal cannot be closed. notify {title, body, level} shows a notification on the desktop. A desktop sees every registration as it happens.',
        inputSchema: object({
          action: { type: 'string', enum: ['list', 'get', 'open', 'focus', 'close', 'notify'] },
          id: { type: 'string' },
          title: { type: 'string' },
          body: { type: 'string' },
          level: { type: 'string', enum: ['info', 'warning', 'error'] },
        }),
        idempotent: false,
        execute: async (input = {}) => {
          try {
            const result = await command({ ...input, op: input.action });
            return JSON.stringify(input.action === 'list' ? { interfaces: result.interfaces.map(brief) } : result);
          } catch (error) {
            return JSON.stringify({ error: String(error.message ?? error) });
          }
        },
      };
    },
  };
  return api;
};

export const desktop = createDesktopBridge();

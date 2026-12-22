import { askToOpen } from './open-url.js';
import { link } from './rpc.js';
import { sandboxId } from './sandbox.js';
import { linuxSettings } from './linux-settings.js';
import { serverReady } from './thebird-base.js';

const MOVED = 'the browser tab that ran the Linux machine closed; it starts again in this tab';
const CANNOT_SHARE = 'another tab runs this Linux machine and could not share it: close that tab, or open this page with ?sandbox=<name> for a machine of its own';

export const startMachine = () => {
  const sandbox = sandboxId();
  const sessions = new Map();
  const watchers = { files: new Set(), progress: new Set(), restarted: new Set(), servers: new Set(), windows: new Set() };
  const tell = (kind, ...args) => {
    for (const watcher of watchers[kind]) watcher(...args);
  };
  let settle;
  const ready = new Promise((resolve, reject) => {
    settle = ({ error, ...state }) => (error ? reject(new Error(error)) : resolve(state));
  });
  ready.catch(() => {});
  const sessionOf = (id) => sessions.get(String(id).split(':')[0]);
  let host = null;
  let peer = null;
  let far = null;
  const table = {
    ready: settle,
    stopped(reason) {
      renew(`the Linux machine stopped (${reason}); it starts again`);
      if (host) launch();
      else share();
    },
    progress: (state) => tell('progress', state),
    servers: (ports, first) => tell('servers', ports, first),
    files: (changes, first) => tell('files', changes, first),
    windows: () => tell('windows'),
    openUrl(url) {
      return askToOpen(url, this.signal);
    },
    output: (id, bytes) => sessionOf(id)?.output(bytes),
    ended: (id, end) => sessionOf(id)?.ended(end),
    takeover: (id, payload) => sessionOf(id).takeover(payload),
    request(payload) {
      return [...sessions.values()][0].request(payload, this.signal);
    },
    verb: (id, name, args) => sessionOf(id).verb(Number(id.split(':')[1]), name, args),
  };

  const connect = () => {
    const { port1, port2 } = new MessageChannel();
    peer = link(port1, table);
    far = port2;
  };

  const join = async (port) => (await host).join(port);

  const renew = (why) => {
    peer.close(new Error(why));
    connect();
    for (const session of sessions.values()) session.ended?.({ type: 'renewed', why });
    tell('restarted');
  };

  const share = async () => {
    const port = far;
    far = null;
    try {
      await serverReady();
      navigator.serviceWorker.controller.postMessage({ join: sandbox }, [port]);
    } catch {
      settle({ error: CANNOT_SHARE });
    }
  };

  const launch = () => {
    host = import('./machine-host.js').then(({ startHost }) => startHost({ sandbox, settings: linuxSettings() }));
    join(far).catch((error) => settle({ error: error.message }));
    far = null;
  };

  const own = () => {
    if (far === null) renew(MOVED);
    launch();
    return new Promise(() => {});
  };

  connect();
  const lock = `thebird-machine:${sandbox}`;
  navigator.locks.request(lock, { ifAvailable: true }, (held) => {
    if (held) return own();
    share();
    navigator.locks.request(lock, own);
    return undefined;
  });
  addEventListener('pagehide', () => peer.post.leave());
  navigator.serviceWorker?.addEventListener('message', ({ data, ports: [port] }) => {
    if (data?.join === sandbox) join(port);
    else if (port) link(port, { owns: (name) => host !== null && name === sandbox, serves: (number) => peer.serves(number), bridge: (request) => peer.bridge(request), bridgeRead: (id) => peer.bridgeRead(id), bridgeCancel: (id) => peer.bridgeCancel(id) });
  });

  const bash = async (command, signal) => {
    const id = crypto.randomUUID();
    const cancel = () => peer.post.cancelBash(id);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      return await peer.bash(id, command);
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  };

  return {
    ready,
    watch(kind, watcher) {
      watchers[kind].add(watcher);
      return () => watchers[kind].delete(watcher);
    },
    openTerminal: (id, size) => peer.openTerminal(id, size),
    type: (id, data) => peer.post.type(id, data),
    resize: (id, cols, rows) => peer.post.resize(id, cols, rows),
    closeTerminal: (id) => peer.post.closeTerminal(id),
    stopServer: (port) => peer.stopServer(port),
    fsOp: (payload) => peer.fsOp(payload),
    run: (command) => peer.bash(crypto.randomUUID(), command),
    addDevice: (kind, picked) => peer.addDevice(kind, picked),
    screen: new Proxy({}, { get: (_, name) => (...args) => peer[name](...args) }),
    serveScreen: (handlers) => Object.assign(table, handlers),
    client(key) {
      const calls = new Map();
      const table = {};
      let started = 0;
      const start = (command, signal) => {
        const id = ++started;
        const call = new AbortController();
        const stop = () => call.abort();
        signal?.addEventListener('abort', stop, { once: true });
        calls.set(id, { stop, done: bash(command, call.signal).finally(() => signal?.removeEventListener('abort', stop)) });
        return id;
      };
      const wait = async (id) => {
        try {
          return await calls.get(id).done;
        } finally {
          calls.delete(id);
        }
      };
      sessions.set(key, table);
      return {
        ready,
        serve: (handlers) => Object.assign(table, handlers),
        fsOp: (payload) => peer.fsOp(payload),
        tool: (command, signal) => wait(start(command, signal)),
        cancelTool() {
          for (const { stop } of calls.values()) stop();
        },
        toolStart: start,
        toolWait: wait,
        async toolKill(id) {
          const call = calls.get(id);
          call?.stop();
          await call?.done;
        },
        runCode: (payload, signal) => peer.runCode({ ...payload, id: `${key}:${payload.id}` }, signal),
        close() {
          sessions.delete(key);
          peer.post.closeTerminal(key);
        },
      };
    },
  };
};

let machine = null;

export const linuxMachine = () => {
  machine ??= startMachine();
  return machine;
};

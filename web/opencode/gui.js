import { shellClient } from '../shell-client.js';
import { workerSettings } from '../settings-panel.js';
import { desktopCall, desktopOffered } from '../freefall.js';
import { guardUnload, work } from '../page-work.js';
import { installEmbeddedBirdman } from '../birdman-frame.js';
import { SANDBOX_PARAM } from '../shims/sandbox.js';
import { link } from '../rpc.js';
import { ORIGIN, remoteFetch } from './tui/remote-fetch.js';

const ROUTED = /^(?:(?:api|auth)\/|openapi\.json$)/;
const here = new URL('./', location.href);
const native = globalThis.fetch.bind(globalThis);
const NativeSocket = globalThis.WebSocket;
const workers = navigator.serviceWorker;
const uncontrolled = !globalThis.crossOriginIsolated && Boolean(workers) && !workers.controller;
const sandbox = new URLSearchParams(location.search).get(SANDBOX_PARAM);
Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true });

if (sandbox) {
  for (const name of ['pushState', 'replaceState']) {
    const write = history[name].bind(history);
    history[name] = (state, unused, url) => {
      if (url === undefined || url === null) return write(state, unused);
      const next = new URL(url, location.href);
      next.searchParams.set(SANDBOX_PARAM, sandbox);
      return write(state, unused, next);
    };
  }
}

const settings = () => JSON.stringify(workerSettings());
const started = settings();
const reloadOnNewSettings = () => {
  if (!work.busy() && settings() !== started) location.reload();
};

const notice = (text) => {
  const shown = document.createElement('div');
  shown.id = 'thebird-notice';
  shown.setAttribute('role', 'alert');
  shown.textContent = text;
  shown.style.cssText = 'position:fixed;z-index:30;left:50%;top:12px;transform:translateX(-50%);max-width:min(36rem,calc(100vw - 2rem));padding:.6rem .8rem;background:#101820;border:1px solid #e1886f;border-radius:10px;color:#edf5f7;font:13px/18px system-ui,sans-serif';
  document.body.append(shown);
};

const connect = async () => {
  const client = shellClient();
  client.serve({
    request({ name, op, args }) {
      if (name !== 'desktop') throw new Error(`opencode's web interface does not handle ${name}: run this in a thebird terminal`);
      return op === 'offered' ? desktopOffered() : desktopCall(op, args, { signal: this.signal });
    },
    working: (source, on) => {
      work.set(`${source}:web`, on);
      if (!on) reloadOnNewSettings();
    },
    opencodeFailed: (message) => notice(`opencode stopped: ${message}. Reload to start it again.`),
  });
  workers?.addEventListener('message', ({ ports: [port] }) => port && link(port, { bridge: (request) => client.bridge(request) }));
  workers?.startMessages();
  await client.ready;
  await client.settings(workerSettings());
  const { port1, port2 } = new MessageChannel();
  await client.transfer('opencodeServe', port2);
  return remoteFetch(port1, native);
};

const reopen = () => {
  location.replace(new URL(`./gui.html${location.search}${location.hash}`, import.meta.url));
  return new Promise(() => {});
};

const server = uncontrolled ? reopen() : connect();
server.catch((error) => notice(`opencode could not start: ${error.message}`));

const routed = (url) => url.host === here.host && url.pathname.startsWith(here.pathname) && ROUTED.test(url.pathname.slice(here.pathname.length));

globalThis.fetch = async (input, init) => {
  const url = new URL(input?.url ?? input, document.baseURI);
  if (!routed(url)) return native(input, init);
  const request = new Request(input, init);
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
  const reach = await server;
  return reach(`${ORIGIN}/${url.pathname.slice(here.pathname.length)}${url.search}`, { method: request.method, headers: request.headers, body, signal: request.signal });
};

class Unconnected extends EventTarget {
  readyState = 0;
  bufferedAmount = 0;
  protocol = '';
  extensions = '';
  binaryType = 'blob';

  constructor(url) {
    super();
    this.url = url;
  }

  send() {}

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    queueMicrotask(() => {
      const closed = new CloseEvent('close', { code: 1001 });
      this.dispatchEvent(closed);
      this.onclose?.(closed);
    });
  }
}

globalThis.WebSocket = new Proxy(NativeSocket, {
  construct: (target, args) => (routed(new URL(args[0], document.baseURI)) ? new Unconnected(String(args[0])) : Reflect.construct(target, args)),
});

guardUnload(globalThis);
installEmbeddedBirdman();
addEventListener('storage', reloadOnNewSettings);

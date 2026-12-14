import { desktop } from './desktop-bridge.js';
import { openFreddieStore } from './freddie/store.js';

const HOST_URL = new URL('./vendor/freddie/host.js', import.meta.url).href;
const TUNNEL = 'freddie-tunnel';
const INTERNAL_BASE = 'http://freddie.internal';

const started = new Map();

export const startPageFreddie = (gmHost, { ui = false } = {}) => {
  if (!started.has(ui)) {
    const booting = import(HOST_URL).then(async ({ start }) => start({ host: gmHost, desktop: (input) => desktop.command(input), ui, gm: () => globalThis.THEBIRD_GM ?? {}, store: ui ? await openFreddieStore() : undefined }));
    booting.catch(() => started.delete(ui));
    started.set(ui, booting);
  }
  return started.get(ui);
};

export const listenFreddieTunnel = ({ target = globalThis, start }) => {
  const live = new Map();
  const serve = async (message, reply) => {
    const controller = new AbortController();
    live.set(message.id, controller);
    let reader;
    controller.signal.addEventListener('abort', () => reader?.cancel().catch(() => {}));
    try {
      const freddie = await start();
      const hasBody = message.method !== 'GET' && message.method !== 'HEAD' && message.body !== null;
      const response = await freddie.fetch(new Request(new URL(message.path, INTERNAL_BASE), {
        method: message.method,
        headers: message.headers,
        body: hasBody ? message.body : undefined,
        signal: controller.signal,
      }));
      reply({ kind: 'head', status: response.status, headers: [...response.headers] });
      reader = response.body?.getReader();
      while (reader && !controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        reply({ kind: 'chunk', bytes: value }, [value.buffer]);
      }
      reply({ kind: 'end' });
    } catch (error) {
      if (!controller.signal.aborted) reply({ kind: 'fail', message: String(error?.message ?? error) });
    } finally {
      live.delete(message.id);
    }
  };
  target.addEventListener('message', (event) => {
    const message = event.data;
    if (!message || message.ns !== TUNNEL || event.source === null || event.source !== target.parent || event.source === target) return;
    if (message.kind === 'abort') {
      live.get(message.id)?.abort();
      return;
    }
    if (message.kind !== 'request') return;
    const origin = event.origin === 'null' ? '*' : event.origin;
    serve(message, (body, transfer) => event.source.postMessage({ ns: TUNNEL, id: message.id, ...body }, origin, transfer ?? []));
  });
};

export const createFreddieBridge = (gmHost) => {
  const start = () => startPageFreddie(gmHost, { ui: true });
  if (globalThis.parent && globalThis.parent !== globalThis) {
    listenFreddieTunnel({ start });
    globalThis.parent.postMessage({ ns: TUNNEL, kind: 'ready' }, '*');
  }
  return { start: () => startPageFreddie(gmHost), startUi: start };
};

import { createDesktopTool, createFileTools } from 'gm-lib';
import { thebirdGmTools } from './gm-host-tools.js';
import { askFreddieStore, FreddieBusyError, openFreddieStore, USE_HERE } from './freddie/store.js';
import { freddieMount, sandboxId } from './shims/sandbox.js';
import { applyGm, onGmChange } from './settings-panel.js';
import { CHAT_PROTOCOL } from './providers.js';
import { followTurns, work } from './page-work.js';

Symbol.dispose ??= Symbol.for('Symbol.dispose');
Symbol.asyncDispose ??= Symbol.for('Symbol.asyncDispose');

const HOST_URL = new URL('./vendor/freddie/host.js', import.meta.url).href;
const TUNNEL = 'freddie-tunnel';
const INTERNAL_BASE = 'http://freddie.internal';

const RELEASE_WAIT_MS = 5000;

const SEARCH_TOOLS = new Set(['glob_files', 'grep_files']);
const pageTools = new WeakMap();

export const freddiePageTools = (gmHost) => {
  if (!pageTools.has(gmHost)) pageTools.set(gmHost, [...thebirdGmTools(gmHost), ...createFileTools(gmHost).filter((tool) => SEARCH_TOOLS.has(tool.name)), ...(gmHost.desktop ? [createDesktopTool(gmHost)] : [])]);
  return pageTools.get(gmHost);
};

const started = new Map();
const watchers = new Set();
const retaken = new WeakSet();
let owner = { state: 'none' };
const demand = { used: false, waiting: 0 };

export const followProtocol = (routes) => {
  const route = routes.route.bind(routes);
  routes.route = (name) => {
    const found = route(name);
    return found && { ...found, protocol: globalThis.THEBIRD_GM?.protocol || CHAT_PROTOCOL };
  };
};

const idle = (work) => (globalThis.requestIdleCallback ? globalThis.requestIdleCallback(work, { timeout: 1500 }) : setTimeout(work, 0));

const announce = (state, detail) => {
  if (state === owner.state && detail?.message === owner.detail?.message) return;
  owner = { state, detail };
  for (const watcher of watchers) watcher(state, detail);
};

const holding = () => owner.state === 'here' || owner.state === 'warm';

const wanted = () => demand.used || demand.waiting > 0;

const use = () => {
  demand.used = true;
  if (owner.state === 'warm') announce('here');
};

const want = (signal, starting) => {
  if (!signal) return use();
  demand.waiting += 1;
  let open = true;
  const settle = (served) => {
    if (!open) return;
    open = false;
    demand.waiting -= 1;
    if (served) use();
  };
  signal.addEventListener('abort', () => settle(false), { once: true });
  starting.then(() => settle(!signal.aborted), () => settle(false));
};

export const watchFreddieOwner = (watcher) => {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
};

export const postFreddieOwner = (target) => {
  const tell = (state, detail) => target.postMessage({ ns: TUNNEL, kind: 'owner', state, sandbox: sandboxId(), ...(detail?.message && { message: detail.message }) }, '*');
  tell(owner.state, owner.detail);
  return watchFreddieOwner(tell);
};

const handOver = async (ui, booting, store, freddie, state) => {
  if (started.get(ui) !== booting) return;
  started.delete(ui);
  await Promise.race([Promise.resolve().then(() => freddie.dispose()).catch(() => {}), new Promise((done) => setTimeout(done, RELEASE_WAIT_MS))]);
  work.drop(ui ? 'window' : 'agent');
  await store.close();
  store.lease.release();
  announce(state, state === 'moved' ? new FreddieBusyError(sandboxId(), 'moved') : undefined);
};

const boot = (gmHost, ui, takeover, using) => {
  if (takeover) announce('asking');
  const opening = ui ? openFreddieStore(undefined, { takeover, use: using, moved: owner.state === 'moved' }) : Promise.resolve();
  const booting = Promise.all([import(HOST_URL), opening]).then(async ([{ start }, store]) => {
    const freddie = await start({ host: gmHost, tools: freddiePageTools(gmHost), ui, gm: () => globalThis.THEBIRD_GM ?? {}, gmSync: { write: applyGm, subscribe: onGmChange }, store });
    followProtocol(freddie.ctx.get('agentEngine').routes);
    followTurns(freddie.ctx, ui ? 'window' : 'agent');
    store?.lease.answer({ takeover: () => handOver(ui, booting, store, freddie, wanted() ? 'moved' : 'yielded'), yield: () => !wanted() && handOver(ui, booting, store, freddie, 'yielded') });
    return freddie;
  });
  started.set(ui, booting);
  booting.then(() => ui && announce(wanted() ? 'here' : 'warm'), (error) => {
    if (started.get(ui) === booting) started.delete(ui);
    opening.then((store) => store?.close().then(() => store.lease.release()), () => {});
    if (ui && !retaken.has(booting)) announce(error?.name === 'FreddieBusyError' ? (error.reason === 'moved' ? 'moved' : 'busy') : 'failed', error);
  });
  return booting;
};

const retake = (gmHost, ui, running) => {
  if (ui && !holding()) {
    retaken.add(running);
    announce('asking');
  }
  const again = () => started.get(ui) ?? boot(gmHost, ui, true, true);
  return running.then(() => (started.get(ui) === running ? running : again()), again);
};

export const startPageFreddie = (gmHost, { ui = false, takeover = false, warm = false, signal } = {}) => {
  const using = ui && !warm;
  const running = started.get(ui);
  if (using && running && !takeover && !holding()) askFreddieStore(freddieMount(), 'yield');
  const starting = !running ? boot(gmHost, ui, takeover && ui, using) : takeover ? retake(gmHost, ui, running) : running;
  if (using) want(signal, starting);
  return starting;
};

export const listenFreddieTunnel = ({ target = globalThis, start }) => {
  const live = new Map();
  const serve = async (message, reply) => {
    const controller = new AbortController();
    live.set(message.id, { controller, reply });
    let reader;
    controller.signal.addEventListener('abort', () => reader?.cancel().catch(() => {}));
    try {
      const freddie = await start({ signal: controller.signal });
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
      if (!controller.signal.aborted) reply({ kind: 'end' });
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
      live.get(message.id)?.controller.abort();
      return;
    }
    if (message.kind === 'takeover') {
      start({ takeover: true }).catch(() => {});
      return;
    }
    if (message.kind !== 'request') return;
    const origin = event.origin === 'null' ? '*' : event.origin;
    serve(message, (body, transfer) => event.source.postMessage({ ns: TUNNEL, id: message.id, ...body }, origin, transfer ?? []));
  });
  return {
    drop: (text) => {
      for (const { controller, reply } of live.values()) {
        controller.abort();
        reply({ kind: 'fail', message: text });
      }
    },
  };
};

const OWNER_TEXT = {
  busy: (sandbox, error) => (error?.stuck ? error.message : `Freddie is open in another tab on the sandbox "${sandbox}".`),
  moved: (sandbox) => `Freddie moved to another tab on the sandbox "${sandbox}"; this tab no longer keeps its sessions.`,
  asking: () => 'Asking the other tab to finish its writes and let Freddie go...',
};

export const freddieOwnerBar = (doc, takeover) => {
  let bar;
  const show = (state, detail) => {
    if (!OWNER_TEXT[state]) {
      bar?.remove();
      bar = undefined;
      return;
    }
    if (!bar) {
      bar = doc.createElement('div');
      bar.id = 'freddie-owner';
      bar.setAttribute('role', 'alert');
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = USE_HERE;
      button.addEventListener('click', () => {
        show('asking');
        takeover().catch(() => {});
      });
      bar.append(doc.createElement('span'), button);
      doc.body.append(bar);
    }
    bar.firstChild.textContent = OWNER_TEXT[state](sandboxId(), detail);
    bar.lastChild.disabled = state === 'asking';
  };
  return show;
};

export const createFreddieBridge = (gmHost) => {
  const start = (options) => startPageFreddie(gmHost, { ...options, ui: true });
  const takeover = () => start({ takeover: true });
  if (globalThis.document) watchFreddieOwner(freddieOwnerBar(globalThis.document, takeover));
  if (globalThis.parent && globalThis.parent !== globalThis) {
    const tunnel = listenFreddieTunnel({ start });
    watchFreddieOwner((state, detail) => state === 'moved' && tunnel.drop(detail.message));
    globalThis.parent.postMessage({ ns: TUNNEL, kind: 'ready' }, '*');
    postFreddieOwner(globalThis.parent);
    if (globalThis.THEBIRD_EMBED !== 'term') idle(() => start({ warm: true }).catch(() => {}));
  }
  return { start: () => startPageFreddie(gmHost), startUi: () => start(), takeover };
};

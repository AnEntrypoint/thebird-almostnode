import { link } from './rpc.js';
import { sandboxId, DEFAULT_SANDBOX, SANDBOX_PARAM } from './shims/sandbox.js';

const CANCEL_GRACE_MS = 1500;
const PING_MS = 1000;
const RUN_CANCELLED = { ok: false, exitCode: 130, signal: null, output: 'cancelled\n' };
const TOOL_RESTARTED = { ok: false, exitCode: 130, signal: null, output: 'cancelled: the command did not stop, so the shell was restarted (its working directory, variables and background commands are gone)\n' };
const after = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));

const gmConfig = () => {
  const value = globalThis.THEBIRD_GM;
  if (!value || typeof value !== 'object') return undefined;
  return { ...value };
};

const journal = (entry) => {
  const list = (globalThis.THEBIRD_GM_JOURNAL ??= []);
  list.push(entry);
  if (list.length > 500) list.splice(0, list.length - 500);
};

const relayBirdman = (worker) => {
  const down = (event) => {
    if (event.data?.channel === 'birdman' && event.data.direction === 'down') window.postMessage(event.data, location.origin);
  };
  const up = (event) => {
    if (event.source === window && event.data?.channel === 'birdman' && event.data.direction === 'up') worker.postMessage(event.data);
  };
  worker.addEventListener('message', down);
  window.addEventListener('message', up);
  return () => window.removeEventListener('message', up);
};

const DEFAULT_WORKER_URL = new URL('./shell-worker.js', import.meta.url).href;

const workerUrlOf = (url, commandTimeoutMs) => {
  const target = new URL(url, globalThis.location?.href);
  if (commandTimeoutMs) target.searchParams.set('commandTimeoutMs', commandTimeoutMs);
  const id = sandboxId();
  if (id !== DEFAULT_SANDBOX) target.searchParams.set(SANDBOX_PARAM, id);
  return commandTimeoutMs || id !== DEFAULT_SANDBOX ? target.href : url;
};

const HELD = Symbol.for('thebird.heldShellWorker');

const takeHeldWorker = (target) => {
  const held = globalThis[HELD] ?? null;
  globalThis[HELD] = null;
  if (held && held.target !== target) held.worker.terminate();
  return held?.target === target ? held : null;
};

export function shellClient({ url = DEFAULT_WORKER_URL, commandTimeoutMs, settings } = {}) {
  let peer = null;
  let stopRelay = null;
  let runId = null;
  let interrupted = null;
  const toolCalls = new Map();
  const unheeded = new Set();
  let toolWatch = null;
  let markReady;
  let markFailed;
  const ready = new Promise((ok, fail) => {
    markReady = ok;
    markFailed = fail;
  });

  const table = {
    stage: (id, stage, at) => journal({ type: 'bash.stage', stage, id, at }),
    output() {},
    takeover() {
      throw new Error('the page takes over for no program');
    },
    request() {
      throw new Error('the page answers no requests');
    },
    verb() {
      throw new Error('the page runs no code body');
    },
  };

  const settleRun = () => {
    runId = null;
    interrupted = null;
  };

  const spawn = () => {
    const target = workerUrlOf(url, commandTimeoutMs);
    const taken = takeHeldWorker(target);
    const worker = taken?.worker ?? new Worker(target, { type: 'module' });
    const online = new Promise((ok) => {
      table.ready = (error) => {
        if (error) markFailed(new Error(error));
        else {
          ok();
          markReady();
        }
      };
    });
    worker.onerror = (event) => markFailed(new Error(event.message || 'shell worker failed to start'));
    stopRelay?.();
    stopRelay = relayBirdman(worker);
    peer = link(worker, table, { gate: online });
    if (!taken) return;
    worker.removeEventListener('message', taken.keep);
    worker.removeEventListener('error', taken.keep);
    for (const event of taken.held) worker.dispatchEvent(event.type === 'error' ? new ErrorEvent('error', { message: event.message }) : new MessageEvent('message', { data: event.data, ports: [...event.ports] }));
  };

  const replaceWorker = () => {
    const settle = {};
    if (runId !== null) settle[runId] = RUN_CANCELLED;
    for (const id of toolCalls.keys()) settle[id] = TOOL_RESTARTED;
    settleRun();
    toolCalls.clear();
    peer.close(new Error('the shell restarted'), settle);
    spawn();
    peer.run('(exit 130)').catch(() => {});
  };

  const answers = () => Promise.race([peer.hasServer(0).then(() => true, () => true), after(PING_MS, false)]);

  const restartOnceSilent = async (pending) => {
    while (pending()) {
      await after(CANCEL_GRACE_MS);
      if (!pending()) return;
      if (!(await answers())) {
        if (pending()) replaceWorker();
        return;
      }
    }
  };

  spawn();

  const publish = () => {
    if (settings) peer.post.settings(settings());
  };

  const own = {
    ready,
    serve: (handlers) => Object.assign(table, handlers),
    run(command) {
      publish();
      const running = peer.run(command, gmConfig());
      runId = running.id;
      running.then(() => runId === running.id && settleRun(), () => {});
      return running;
    },
    cancel() {
      peer.post.cancel();
      if (runId === null) return;
      if (interrupted === runId) return replaceWorker();
      const id = (interrupted = runId);
      restartOnceSilent(() => runId === id);
    },
    tool(command, key) {
      publish();
      const running = peer.tool(command, key);
      toolCalls.set(running.id, key);
      const ended = () => toolCalls.delete(running.id);
      running.then(ended, ended);
      return running;
    },
    toolStart(...args) {
      publish();
      return peer.toolStart(...args);
    },
    cancelTool(key) {
      peer.post.cancelTool(key);
      for (const [id, owner] of toolCalls) if (key === undefined || owner === key) unheeded.add(id);
      if (unheeded.size === 0 || toolWatch !== null) return;
      toolWatch = restartOnceSilent(() => [...unheeded].some((id) => toolCalls.has(id))).finally(() => {
        unheeded.clear();
        toolWatch = null;
      });
    },
    resize: (cols, rows) => peer.post.resize(cols, rows),
    transfer: (name, port) => ready.then(() => peer.port.postMessage({ m: name, a: [] }, [port])),
    close() {
      settleRun();
      toolCalls.clear();
      stopRelay?.();
      peer.close();
    },
  };
  return new Proxy(own, { get: (target, name) => target[name] ?? (typeof name === 'string' && name !== 'then' ? (...args) => peer[name](...args) : undefined) });
}

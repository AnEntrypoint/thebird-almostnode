import { link } from './rpc.js';
import { sandboxId, DEFAULT_SANDBOX, SANDBOX_PARAM } from './shims/sandbox.js';

const CANCEL_GRACE_MS = 1500;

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

export function shellClient({ url = new URL('./shell-worker.js', import.meta.url).href, commandTimeoutMs } = {}) {
  let peer = null;
  let stopRelay = null;
  let runId = null;
  let grace = null;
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
    feature() {
      throw new Error('the page applies no feature requests');
    },
    verb() {
      throw new Error('the page runs no code body');
    },
  };

  const settleRun = () => {
    runId = null;
    clearTimeout(grace);
    grace = null;
  };

  const workerUrl = () => {
    const target = new URL(url, globalThis.location?.href);
    if (commandTimeoutMs) target.searchParams.set('commandTimeoutMs', commandTimeoutMs);
    const id = sandboxId();
    if (id !== DEFAULT_SANDBOX) target.searchParams.set(SANDBOX_PARAM, id);
    return commandTimeoutMs || id !== DEFAULT_SANDBOX ? target.href : url;
  };

  const spawn = () => {
    const worker = new Worker(workerUrl(), { type: 'module' });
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
  };

  const replaceWorker = () => {
    const id = runId;
    settleRun();
    peer.close(new Error('the shell restarted'), { [id]: { ok: false, exitCode: 130, signal: null, output: 'cancelled\n' } });
    spawn();
    peer.run('(exit 130)').catch(() => {});
  };

  spawn();

  const own = {
    ready,
    serve: (handlers) => Object.assign(table, handlers),
    run(command) {
      const running = peer.run(command, gmConfig());
      runId = running.id;
      running.then(() => runId === running.id && settleRun(), () => {});
      return running;
    },
    cancel() {
      peer.post.cancel();
      if (runId !== null && grace === null) grace = setTimeout(replaceWorker, CANCEL_GRACE_MS);
    },
    cancelTool: () => peer.post.cancelTool(),
    resize: (cols, rows) => peer.post.resize(cols, rows),
    close() {
      clearTimeout(grace);
      stopRelay?.();
      peer.close();
    },
  };
  return new Proxy(own, { get: (target, name) => target[name] ?? (typeof name === 'string' && name !== 'then' ? (...args) => peer[name](...args) : undefined) });
}
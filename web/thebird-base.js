const base = new URL('../', import.meta.url);
const READY_CAP_MS = 30000;

const registerWorker = async () => {
  if (!globalThis.navigator?.serviceWorker) return { ok: false, reason: 'this browser exposes no service worker API (a private window, an insecure origin or service workers disabled)' };
  return navigator.serviceWorker.register(new URL('sw.js', base), { type: 'module', scope: base.pathname, updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).then(() => ({ ok: true }), (error) => ({ ok: false, reason: `registering ${new URL('sw.js', base).pathname} failed: ${error?.message ?? error}` }));
};

const inWorker = typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope;

const workerRegistration = inWorker ? Promise.resolve({ ok: true }) : registerWorker();

export const baseHref = base.href;

export const endpoint = (path) => new URL(`__thebird/${path}`, base).href;

const within = (work, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('the thebird service worker did not take control of this page')), ms);
  work.then((value) => {
    clearTimeout(timer);
    resolve(value);
  }, (error) => {
    clearTimeout(timer);
    reject(error);
  });
});

const controllerOf = (worker) => worker.controller ?? new Promise((resolve) => worker.addEventListener('controllerchange', () => resolve(worker.controller), { once: true }));

export const serverReady = () => {
  return within(workerRegistration.then((registered) => {
    if (!registered.ok) throw new Error(`the thebird service worker is not running: ${registered.reason}`);
    return inWorker ? true : controllerOf(navigator.serviceWorker);
  }), READY_CAP_MS);
};

import { link } from './rpc.js';
import { failWire, killWire } from './sync-wire.js';

const ANSWER_MS = 500;

const openHelper = (shared, port) => {
  const worker = new Worker(new URL('./sync-worker.js', import.meta.url), { type: 'module' });
  const nested = helperPool();
  const peer = link(worker, nested.table);
  const close = () => {
    nested.close();
    peer.close();
  };
  worker.onerror = (event) => failWire(shared, event.message || 'the helper for synchronous commands failed to start');
  worker.postMessage({ m: 'serve', a: [shared] }, [port]);
  return {
    close,
    interrupt() {
      nested.interrupt();
      peer.post.interrupt();
      const timer = setTimeout(() => {
        close();
        killWire(shared);
      }, ANSWER_MS);
      peer.answers().then(() => clearTimeout(timer), () => {});
    },
  };
};

export const helperPool = () => {
  const open = new Map();
  const close = (id) => {
    open.get(id)?.close();
    open.delete(id);
  };
  return {
    table: {
      openHelper(id, shared) {
        open.set(id, openHelper(shared, this.ports[0]));
      },
      closeHelper: close,
    },
    interrupt: () => open.forEach((helper) => helper.interrupt()),
    close: () => [...open.keys()].forEach(close),
  };
};

import { link } from './rpc.js';

const spawnBrain = () => new Worker(new URL('./freefall-brain-worker.js', import.meta.url), { type: 'module' });

export const createFreefallBrain = ({ model, onMessage, onClosed, onStatus, spawn = spawnBrain }) => {
  let worker = null;
  let started = null;

  const start = () => {
    started ??= new Promise((resolve, reject) => {
      const port = spawn();
      port.onerror = (event) => reject(new Error(event.message || 'the Freefall worker did not load'));
      worker = link(port, { ready: resolve, message: onMessage, closed: onClosed, status: onStatus });
    }).then(() => worker.start(model())).catch((error) => {
      worker?.close(error);
      worker = null;
      started = null;
      throw error;
    });
    return started;
  };

  return {
    connect: async () => {
      await start();
      await worker.configure(model());
      await worker.connect();
    },
    receive: (item) => worker?.post.receive(item),
    disconnect: () => worker?.post.disconnect(),
    configure: async () => {
      if (started) await started.then(() => worker.configure(model()));
    },
    control: async (op, args, { signal } = {}) => {
      await start();
      const reply = JSON.parse(await worker.control(JSON.stringify({ ...args, op }), signal ?? new AbortController().signal));
      if (reply.error) throw new Error(reply.error);
      if (reply.offline) throw new Error('Freefall is not running in this desktop');
      return reply.value;
    },
  };
};

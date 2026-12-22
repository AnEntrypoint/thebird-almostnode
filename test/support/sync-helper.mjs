import { Worker } from 'node:worker_threads';
import { provideHelper } from '../../web/sync-helper.js';

provideHelper((port, shared) => {
  const worker = new Worker(new URL('./sync-helper-worker.mjs', import.meta.url), { workerData: { port, shared }, transferList: [port] });
  worker.unref();
  return () => worker.terminate();
});

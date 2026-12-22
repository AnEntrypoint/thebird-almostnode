import './page-globals.mjs';
import { workerData } from 'node:worker_threads';
import { failWire } from '../../web/sync-wire.js';

const { port, shared } = workerData;
try {
  const { serveChildren } = await import('../../web/sync-server.js');
  await import('./sync-helper.mjs');
  await serveChildren(port, shared);
} catch (error) {
  failWire(shared, String(error?.stack ?? error));
}

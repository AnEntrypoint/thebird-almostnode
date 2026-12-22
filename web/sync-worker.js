import { Buffer } from './shims/buffer.js';
import { page } from './page-link.js';
import { useHelpersOfPage } from './page-helper.js';
import { serveChildren } from './sync-server.js';
import { failWire } from './sync-wire.js';

globalThis.Buffer = Buffer;
useHelpersOfPage();

let serving = null;

Object.assign(page.table, {
  serve(shared) {
    serving = serveChildren(this.ports[0], shared);
    serving.catch((error) => failWire(shared, String(error?.stack ?? error)));
  },
  async interrupt() {
    (await serving)?.interrupt();
  },
  answers: () => true,
});

import { framePort } from '../../guest/network/frame-port.js';
import { link } from '../../guest/network/rpc.js';
import { createPageFetch } from './page-fetch.js';

export const pageNetwork = (log) => async ({ stdin, stdout }) => {
  const output = stdout.getWriter();
  const port = framePort((bytes) => output.write(bytes).catch(() => {}));
  const { close, ...calls } = createPageFetch();
  const peer = link(port, { ...calls, ready: () => log('[thebird] the machine reaches the internet through this page') });
  for await (const bytes of stdin) port.take(bytes);
  peer.close();
  close();
};

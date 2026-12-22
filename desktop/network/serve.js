import { textOf } from '../../guest/network/bytes.js';
import { framePort } from '../../guest/network/frame-port.js';
import { link } from '../../guest/network/rpc.js';
import { createPageFetch } from './page-fetch.js';

const RESTART_MS = 1000;

const runOnce = async (vm, program, log) => {
  const running = await vm.spawn('ip', ['netns', 'exec', 'page', 'node', program], { user: 'root', pty: false });
  const input = running.stdin.getWriter();
  const port = framePort((bytes) => input.write(bytes).catch(() => {}));
  const peer = link(port, { ...createPageFetch(), ready: () => log('[thebird] the machine reaches the internet through this page') });
  (async () => {
    for await (const bytes of running.stderr) log(`[network] ${textOf(bytes)}`);
  })();
  for await (const bytes of running.stdout) port.take(bytes);
  peer.close();
};

export const serveNetwork = async (vm, program, log) => {
  let running = true;
  vm.exited.then(() => (running = false));
  while (running) {
    await runOnce(vm, program, log).catch((error) => log(`[network] ${error.message}`));
    if (running) await new Promise((resolve) => setTimeout(resolve, RESTART_MS));
  }
};

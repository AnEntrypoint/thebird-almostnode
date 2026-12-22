import { createKernel as create } from 'unkernel-page/sdk.ts';
import { guestFs } from './guest-fs.js';
import { serveNetwork } from './network/serve.js';

export * from 'unkernel-page/sdk.ts';

const TOOLS = '/opt/thebird';

const answers = (url) => new Promise((resolve) => {
  const socket = new WebSocket(url);
  socket.onopen = () => {
    socket.close();
    resolve(true);
  };
  socket.onerror = () => resolve(false);
});

const relayed = async (net) => net.tailscale !== undefined || (await Promise.all(net.backend.servers.map(answers))).includes(true);
const direct = ({ backend: { kind, servers }, ...net }) => ({ ...net, backend: { kind, servers } });

export const createKernel = async (options) => {
  const { net, log } = options;
  const relay = net && await relayed(net);
  const vm = await create({ ...options, net: relay ? direct(net) : undefined, mounts: { ...options.mounts, [TOOLS]: { fs: await guestFs(), readOnly: true } } });
  const network = net && !relay ? 'page' : 'kernel';
  vm.exec('bash', [`${TOOLS}/boot/boot.sh`], { user: 'root', env: { NETWORK: network } }).then(({ exitCode, stdout, stderr }) => {
    if (exitCode !== 0) throw new Error(`boot.sh ended with ${exitCode}: ${stderr || stdout}`);
    if (network === 'page') return serveNetwork(vm, `${TOOLS}/network/network.js`, log);
  }).catch((error) => log(`[thebird] ${error.message}`));
  return vm;
};

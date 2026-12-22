import { KW } from 'unkernel-page/kw.ts';
import { browserNet, browserNetSpec, DEFAULT_WISP_SERVERS } from 'unkernel-page/net.ts';
import { createKernel as create, openDistroDisk as open } from 'unkernel-page/sdk.ts';
import { driveMachine } from './drive/machine.js';
import { guestFs } from './guest-fs.js';
import { serveNetwork } from './network/serve.js';
import { importOldWorkspace } from './old-workspace.js';
import { DEFAULT } from './sandbox.js';

export * from 'unkernel-page/sdk.ts';

const TOOLS = '/opt/thebird';
const RELAY_MS = 3000;
const IMAGE = { ignoreValidator: true, sha256: import.meta.env.THEBIRD_IMAGE };

const opened = (url) => new Promise((resolve, reject) => {
  const socket = new WebSocket(url);
  const end = (settle) => () => {
    socket.close();
    settle();
  };
  socket.onopen = end(resolve);
  socket.onerror = reject;
  setTimeout(end(reject), RELAY_MS);
});

const relayed = async ({ net, worker, log, restore }) => {
  const { tailscale } = net;
  const servers = KW.config.wisp ?? DEFAULT_WISP_SERVERS;
  const reached = () => Promise.any(servers.map(opened)).then(() => true, () => false);
  if (!(restore ? restore.devices.network : tailscale || await reached())) return undefined;
  return (worker || tailscale ? browserNetSpec : browserNet)({ enabled: true, servers, routes: null, tailscale, log });
};

const start = async (vm, network, log) => {
  const sandbox = globalThis.THEBIRD_SANDBOX ?? DEFAULT;
  const { exitCode, stdout, stderr } = await vm.exec('bash', [`${TOOLS}/boot/boot.sh`], { user: 'root', env: { NETWORK: network, SANDBOX: sandbox } });
  if (exitCode !== 0) throw new Error(`boot.sh ended with ${exitCode}: ${stderr || stdout}`);
  if (sandbox === DEFAULT) importOldWorkspace(vm).catch((error) => log(`[thebird] the files of the earlier thebird were not copied: ${error.message}`));
  if (network === 'page') await serveNetwork(vm, `${TOOLS}/network/network.js`, log);
};

export const openDistroDisk = (url, options) => open(url, { ...options, ...IMAGE });

export const createKernel = async (options) => {
  const [net, fs] = await Promise.all([options.net && relayed(options), guestFs()]);
  const distro = typeof options.distro === 'string' ? { kind: 'http', url: options.distro, ...IMAGE } : options.distro;
  const { commands, mounts } = driveMachine();
  const vm = await create({ ...options, distro, net, commands: { ...options.commands, ...commands, 'open-app': ({ args: [id] }) => KW.openApp(id) }, mounts: { ...options.mounts, ...mounts, [TOOLS]: { fs, readOnly: true } } });
  start(vm, options.net && !net ? 'page' : 'kernel', options.log).catch((error) => options.log(`[thebird] ${error.message}`));
  return vm;
};

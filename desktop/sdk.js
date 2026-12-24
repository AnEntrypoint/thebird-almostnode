import { KW } from 'unkernel-page/kw.ts';
import { browserNet, browserNetSpec, DEFAULT_WISP_SERVERS } from 'unkernel-page/net.ts';
import { createKernel as create, openDistroDisk as open } from 'unkernel-page/sdk.ts';
import { driveMachine } from './drive/machine.js';
import { guestFs } from './guest-fs.js';
import { npmPackage } from './network/npm-package.js';
import { pageNetwork } from './network/serve.js';
import { onMissing } from './newer-site.js';
import { importOldWorkspace } from './old-workspace.js';
import { keepRoom } from './room.js';
import { DEFAULT } from './sandbox.js';

export * from 'unkernel-page/sdk.ts';

const TOOLS = '/opt/thebird';
const RELAY_MS = 3000;
const NEWER = 'thebird has a newer version, and this page can no longer load every program. Save your work, then reload.';
const NEWER_MS = 10_000;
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

const relays = () => KW.config.wisp ?? DEFAULT_WISP_SERVERS;

export const relayReached = () => Promise.any(relays().map(opened)).then(() => true, () => false);

const relayed = async ({ net, worker, log, restore }) => {
  const { tailscale } = net;
  if (!(restore ? restore.devices.network : tailscale || await relayReached())) return undefined;
  return (worker || tailscale ? browserNetSpec : browserNet)({ enabled: true, servers: relays(), routes: null, tailscale, log });
};

const start = async (vm, network, log) => {
  const sandbox = globalThis.THEBIRD_SANDBOX ?? DEFAULT;
  const { exitCode, stdout, stderr } = await vm.exec('bash', [`${TOOLS}/boot/boot.sh`], { user: 'root', env: { NETWORK: network, SANDBOX: sandbox } });
  if (exitCode !== 0) throw new Error(`boot.sh ended with ${exitCode}: ${stderr || stdout}`);
  if (sandbox === DEFAULT) importOldWorkspace(vm).catch((error) => log(`[thebird] the files of the earlier thebird were not copied: ${error.message}`));
};

onMissing(() => KW.ui.toast(NEWER, { action: 'Reload', run: () => location.reload(), ms: NEWER_MS }));

export const openDistroDisk = (url, options) => open(url, { ...options, ...IMAGE });

export const createKernel = async (options) => {
  const [net, fs] = await Promise.all([options.net && relayed(options), guestFs()]);
  const distro = typeof options.distro === 'string' ? { kind: 'http', url: options.distro, ...IMAGE } : options.distro;
  const { commands, mounts } = driveMachine();
  const throughPage = options.net && !net;
  const vm = await create({
    ...options,
    distro,
    net,
    commands: {
      ...options.commands,
      ...commands,
      ...(throughPage && { 'page-network': pageNetwork(options.log) }),
      'open-app': ({ args: [id] }) => KW.openApp(id),
      'npm-package': npmPackage,
      'freefall-screen': async (call) => (await import('./freefall/client.js')).attach(call),
    },
    mounts: { ...options.mounts, ...mounts, [TOOLS]: { fs, readOnly: true, requestTimeout: 0 } },
  });
  keepRoom(vm, `${TOOLS}/boot/room.sh`, options.log);
  start(vm, throughPage ? 'page' : 'kernel', options.log).catch((error) => options.log(`[thebird] ${error.message}`));
  return vm;
};

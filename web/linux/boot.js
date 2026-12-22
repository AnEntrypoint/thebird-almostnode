import { GUEST, runGuestProgram } from './guest-program.js';
import { createPageFetch } from './page-fetch.js';
import { createSiteFs } from './site-fs.js';

const BUNDLE = '/etc/ssl/certs/ca-certificates.crt';
const SHELL_ENV = { BROWSER: 'open', COLORTERM: 'truecolor', LANG: 'C.UTF-8', NODE_COMPILE_CACHE: '/var/cache/node', THEBIRD: '1' };
const PAGE_NETWORK_ENV = { NODE_EXTRA_CA_CERTS: '/usr/local/share/ca-certificates/thebird.crt', REQUESTS_CA_BUNDLE: BUNDLE, SSL_CERT_FILE: BUNDLE };
const RESTART_MS = 1000;

const servePageNetwork = async (vm, transport, log) => {
  const table = createPageFetch({ transport });
  let running = true;
  vm.exited.then(() => (running = false));
  while (running) {
    try {
      const { ended } = await runGuestProgram(vm, 'network', ['ip', 'netns', 'exec', 'page', 'node', `${GUEST}/network.mjs`], { table, log, user: 'root' });
      await ended;
    } catch (error) {
      log(error.message);
    }
    if (running) await new Promise((resolve) => setTimeout(resolve, RESTART_MS));
  }
};

export const bootMachine = async ({ createKernel, options, site, old = null, wisp = null, tailscale = null, transport, log = () => {} }) => {
  const kernelNetwork = Boolean(wisp || tailscale);
  const vm = await createKernel({
    ...options,
    worker: true,
    ...(kernelNetwork ? { net: { kind: 'net', backend: { kind: 'wisp', servers: wisp ?? [] }, ...(tailscale ? { tailscale } : {}) } } : {}),
    mounts: { '/run/thebird': { fs: createSiteFs({ held: { '/package.json': '{"type":"module"}' }, ...site }), readOnly: true }, ...(old ? { '/run/thebird-old': { fs: old, readOnly: true } } : {}) },
    log,
  });
  const { exitCode, stderr } = await vm.exec('bash', [`${GUEST}/boot.sh`], { user: 'root', env: { NETWORK: kernelNetwork ? 'kernel' : 'page' } });
  if (exitCode !== 0) throw new Error(`setting up the Linux machine failed: ${stderr.trim()}`);
  if (!kernelNetwork) servePageNetwork(vm, transport, log);
  return { vm, environment: { ...SHELL_ENV, ...(kernelNetwork ? {} : PAGE_NETWORK_ENV) } };
};

import { DEFAULT, sandboxIn } from './sandbox.js';

const RELOADED = 'thebird.isolating';

const isolate = async () => {
  if (crossOriginIsolated || !navigator.serviceWorker || sessionStorage.getItem(RELOADED)) return;
  sessionStorage.setItem(RELOADED, '1');
  await navigator.serviceWorker.register(new URL('sw.js', new URL(import.meta.env.BASE_URL, location.href)));
  await navigator.serviceWorker.ready;
  location.reload();
  await new Promise(() => {});
};

globalThis.THEBIRD_SANDBOX = sandboxIn(location.search);
if (THEBIRD_SANDBOX !== DEFAULT) document.title = `${THEBIRD_SANDBOX} (thebird)`;
await isolate().finally(() => sessionStorage.removeItem(RELOADED)).catch((error) => console.warn(`one processor only: ${error.message}`));
import('./seed.js').then(({ seedEarly }) => seedEarly()).catch((error) => console.warn(`no head start on the started machine: ${error.message}`));
await import('unkernel-page/main.tsx');

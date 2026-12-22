import { page } from './page-link.js';
import { provideHelper } from './sync-helper.js';

export const useHelpersOfPage = () => {
  if (!globalThis.crossOriginIsolated) return;
  let count = 0;
  provideHelper((port, shared) => {
    const id = ++count;
    page.port.postMessage({ m: 'openHelper', a: [id, shared] }, [port]);
    return () => page.port.postMessage({ m: 'closeHelper', a: [id] });
  });
};

const channel = () => new BroadcastChannel(`thebird-newer-${globalThis.THEBIRD_SANDBOX ?? self.name}`);
let page;

export const missing = () => (page ??= channel()).postMessage(null);

export const onMissing = (tell) => {
  addEventListener('vite:preloadError', tell);
  channel().onmessage = tell;
};

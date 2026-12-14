const HOST_URL = new URL('./vendor/freddie/host.js', import.meta.url).href;

let started = null;

export const startPageFreddie = (gmHost) => {
  started ??= import(HOST_URL).then(({ start }) => start({ host: gmHost, gm: () => globalThis.THEBIRD_GM ?? {} }));
  started.catch(() => {
    started = null;
  });
  return started;
};

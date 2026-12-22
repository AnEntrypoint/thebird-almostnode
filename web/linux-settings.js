import { baseHref, endpoint } from './thebird-base.js';

const STORE = 'thebird.linux';

const stored = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {};
  } catch {
    return {};
  }
};

export const saveLinuxSettings = (patch) => localStorage.setItem(STORE, JSON.stringify({ ...stored(), ...patch }));

export const linuxSettings = () => ({
  image: new URL('linux/debian.erofs', baseHref).href,
  relay: endpoint('wisp').replace(/^http/, 'ws'),
  ...stored(),
});

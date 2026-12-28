const KEY = 'thebird.relay';
const PATH = '/__thebird/wisp';
const LINK = /^#relay=(?:off|(\d{1,5})\.([\w-]{32,128}))$/;

export const takeLink = ({ hash, pathname, search }, store, history) => {
  const found = LINK.exec(hash);
  if (!found) return false;
  if (found[1]) store.setItem(KEY, `${found[1]}.${found[2]}`);
  else store.removeItem(KEY);
  history.replaceState(history.state, '', `${pathname}${search}`);
  return true;
};

export const pairedRelay = (store) => {
  const [port, token] = store.getItem(KEY)?.split('.') ?? [];
  return token && Number(port) <= 65535 ? `ws://127.0.0.1:${port}${PATH}?pair=${token}` : undefined;
};

const CHANNEL = 'birdman';
const RELAY_CHANNEL = 'birdman-relay';
const states = new WeakMap();

const originOf = (win) => {
  const ancestor = win.location?.ancestorOrigins?.[0];
  if (ancestor) return ancestor;
  const referrer = win.document?.referrer;
  return referrer && URL.canParse(referrer) ? new URL(referrer).origin : null;
};

export const embeddedBirdman = (win = globalThis.window) => states.get(win) ?? { embedded: Boolean(win?.parent && win.parent !== win), relayed: false, parentOrigin: null };

export const installEmbeddedBirdman = (win = globalThis.window) => {
  if (!win?.parent || win.parent === win) return null;
  const state = { embedded: true, relayed: false, parentOrigin: originOf(win) };
  states.set(win, state);
  win.addEventListener('message', (event) => {
    const data = event.data;
    if (event.source === win) {
      if (data?.channel === CHANNEL && data.direction === 'down' && state.parentOrigin) win.parent.postMessage(data, state.parentOrigin);
      return;
    }
    if (event.source !== win.parent || event.origin !== state.parentOrigin) return;
    if (data?.channel === RELAY_CHANNEL && data.kind === 'ready') state.relayed = true;
    if (data?.channel === CHANNEL && data.direction === 'up') win.dispatchEvent(new win.MessageEvent('message', { data, source: win, origin: win.location.origin }));
  });
  return state;
};

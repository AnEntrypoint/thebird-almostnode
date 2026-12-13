// Birdman inside an embedding desktop. The extension answers only the top window
// of the tab it is granted on, so when this page is an iframe the desktop page
// carries Birdman messages up and its replies down. A reply arrives from the
// parent with the parent as its source; Birdman's client accepts only messages
// whose source is its own window, so the reply is re-dispatched here with this
// window as the source.

const CHANNEL = 'birdman';

export const installEmbeddedBirdman = (win = globalThis.window) => {
  if (!win || win.parent === win) return false;
  win.addEventListener('message', (event) => {
    if (event.source !== win.parent) return;
    const data = event.data;
    if (data?.channel !== CHANNEL || data.direction !== 'up') return;
    win.dispatchEvent(new win.MessageEvent('message', { data, source: win, origin: win.location.origin }));
  });
  return true;
};

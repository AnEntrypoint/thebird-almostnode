const CHANNEL = 'birdman';

const is = (data, direction) => data?.channel === CHANNEL && data.direction === direction;

export const relayBirdman = (worker, scope = globalThis) => {
  const framed = Boolean(scope.window);
  const down = ({ data }) => {
    if (!is(data, 'down')) return;
    if (framed) scope.postMessage(data, scope.location.origin);
    else scope.postMessage(data);
  };
  const up = (event) => {
    if (framed && event.source !== scope.window) return;
    if (is(event.data, 'up')) worker.postMessage(event.data);
  };
  worker.addEventListener('message', down);
  scope.addEventListener('message', up);
  return () => {
    worker.removeEventListener('message', down);
    scope.removeEventListener('message', up);
  };
};

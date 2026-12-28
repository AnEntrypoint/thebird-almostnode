import { parentPort, workerData } from 'node:worker_threads';
import { openSandbox } from './drive-sandbox.mjs';

const { token, ...options } = workerData;
const Real = Date;
const asked = new Map();
let step = 0;

globalThis.Date = class extends Real {
  constructor(...how) {
    super(...(how.length ? how : [Date.now()]));
  }
  static now() {
    return Real.now() + step;
  }
};

const fetch = (url, { method, headers, body } = {}) => new Promise((resolve, reject) => {
  asked.set(asked.size, { resolve, reject });
  parentPort.postMessage({ ask: asked.size - 1, url: String(url), how: { method, headers: Object.fromEntries(new Headers(headers)), body } });
});

let box = null;
parentPort.on('message', ({ answer, error, status, headers, body, cut, clock, look, hold }) => {
  if (hold) {
    parentPort.postMessage({ held: true });
    Atomics.wait(hold, 0, 0);
  }
  if (clock !== undefined) step = clock;
  if (look) {
    const { state, busy } = box?.engine ?? { state: {}, busy: [] };
    const bases = box ? [...box.store.items.values()].map(({ base }) => base?.path).filter(Boolean) : [];
    parentPort.postMessage({ saved: box !== null && state.online === true && !state.blocked && !state.settling && busy.size + state.waiting + state.coming === 0, logged: box?.logged, bases, text: box?.describe(), history: box?.engine.history.slice(0, 30).map(({ what, path, copy, from }) => [what, path, copy ?? from ?? ''].join(' | ')) });
  }
  if (answer === undefined) return;
  const { resolve, reject } = asked.get(answer);
  asked.set(answer, null);
  if (error) return reject(new TypeError(error));
  resolve(new Response([204, 308].includes(status) ? null : !cut ? body : new ReadableStream({
    start(controller) {
      controller.enqueue(body.subarray(0, Math.ceil(body.length / 2)));
      if (cut === 'clean') controller.close();
      else controller.error(new TypeError('network error'));
    },
  }), { status, headers }));
});

box = await openSandbox({ after() {} }, { fetch, tokenSeconds: 3600, token: () => token }, options);
parentPort.postMessage({ ready: true });

class PageWorker extends EventTarget {
  #port;

  constructor(url, options) {
    super();
    const { port1, port2 } = new MessageChannel();
    this.#port = port1;
    port1.onmessage = ({ data: { type, ...fields } }) => this.dispatchEvent(Object.assign(new Event(type), fields));
    postMessage({ nested: String(url), options }, [port2]);
  }

  postMessage(message, transfer) {
    this.#port.postMessage({ message }, transfer);
  }

  terminate() {
    this.#port.postMessage({ ended: true });
  }
}

export const Worker = !globalThis.document && /Firefox\//.test(navigator.userAgent) ? PageWorker : globalThis.Worker;

export const hostNested = (owner) => {
  const workers = new Set();
  owner.addEventListener('message', (event) => {
    const { nested, options } = event.data;
    if (!nested) return;
    event.stopImmediatePropagation();
    const [port] = event.ports;
    const worker = new globalThis.Worker(nested, options);
    workers.add(worker);
    port.onmessage = ({ data: { message, ended } }) => {
      if (!ended) return worker.postMessage(message);
      worker.terminate();
      workers.delete(worker);
    };
    worker.onmessage = ({ data }) => port.postMessage({ type: 'message', data });
    worker.onerror = ({ message }) => port.postMessage({ type: 'error', message });
  });
  owner.terminate = () => {
    workers.forEach((worker) => worker.terminate());
    globalThis.Worker.prototype.terminate.call(owner);
  };
};

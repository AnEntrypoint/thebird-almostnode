export const ORIGIN = 'http://opencode.internal';

export const remoteFetch = (port, native) => {
  const open = new Map();
  let next = 0;
  port.onmessage = ({ data }) => {
    const call = open.get(data.id);
    if (call) call[data.type](data);
  };

  return async (input, init) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin !== ORIGIN) return native(request);
    const id = (next += 1);
    const body = request.body ? new Uint8Array(await request.arrayBuffer()) : undefined;
    request.signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      let reading;
      let controller;
      const done = () => {
        open.delete(id);
        request.signal.removeEventListener('abort', abort);
      };
      const abort = () => {
        done();
        port.postMessage({ type: 'cancel', id });
        const reason = request.signal.reason;
        reject(reason);
        controller?.error(reason);
        reading?.();
      };
      request.signal.addEventListener('abort', abort, { once: true });
      open.set(id, {
        head: ({ status, statusText, headers, streamed }) => {
          const stream = streamed ? new ReadableStream({
            start: (value) => {
              controller = value;
            },
            pull: () => new Promise((settle) => {
              reading = settle;
              port.postMessage({ type: 'pull', id });
            }),
            cancel: () => {
              done();
              port.postMessage({ type: 'cancel', id });
            },
          }) : null;
          if (!streamed) done();
          resolve(new Response(stream, { status, statusText, headers }));
        },
        chunk: ({ chunk }) => {
          controller.enqueue(chunk);
          reading?.();
        },
        end: () => {
          done();
          controller.close();
          reading?.();
        },
        error: ({ message }) => {
          done();
          const error = new TypeError(message);
          reject(error);
          controller?.error(error);
          reading?.();
        },
      });
      port.postMessage({ type: 'request', id, url: request.url, method: request.method, headers: [...request.headers], body });
    });
  };
};

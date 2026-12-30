export const serveFetch = (port, handle) => {
  const open = new Map();
  const drop = (call) => {
    call.stop.abort();
    call.reader?.cancel().catch(() => {});
  };
  port.onmessage = async ({ data }) => {
    const { type, id } = data;
    const call = open.get(id);
    if (type === 'cancel') {
      open.delete(id);
      if (call) drop(call);
      return;
    }
    try {
      if (type === 'request') {
        const stop = new AbortController();
        const current = { stop, reader: null };
        open.set(id, current);
        const response = await handle(new Request(data.url, { method: data.method, headers: data.headers, body: data.body, signal: stop.signal }));
        if (!open.has(id)) return response.body?.cancel();
        current.reader = response.body?.getReader() ?? null;
        port.postMessage({ type: 'head', id, status: response.status, statusText: response.statusText, headers: [...response.headers], streamed: current.reader !== null });
        if (!current.reader) open.delete(id);
      } else if (type === 'pull' && call?.reader) {
        const { done, value } = await call.reader.read();
        if (!open.has(id)) return;
        if (done) open.delete(id);
        port.postMessage(done ? { type: 'end', id } : { type: 'chunk', id, chunk: value });
      }
    } catch (error) {
      if (!open.delete(id)) return;
      port.postMessage({ type: 'error', id, message: error.message });
    }
  };
  return () => {
    for (const call of open.values()) drop(call);
    open.clear();
    port.close();
  };
};

const cancelled = () => Object.assign(new Error('cancelled'), { cancelled: true });
const reason = (error) => String(error?.message ?? error);
const isSignal = (value) => typeof AbortSignal !== 'undefined' && value instanceof AbortSignal;

export const link = (port, table = {}, { gate = null } = {}) => {
  const pending = new Map();
  const running = new Map();
  let next = 1;
  const send = (data) => (gate ? gate.then(() => port.postMessage(data)) : port.postMessage(data));
  const reply = (data) => {
    try {
      port.postMessage(data);
    } catch (error) {
      port.postMessage({ i: data.i, ok: false, e: reason(error) });
    }
  };

  const call = (m, a = [], signal) => {
    if (signal?.aborted) return Promise.reject(cancelled());
    const i = next++;
    const settled = new Promise((ok, no) => {
      const stop = () => {
        if (!pending.delete(i)) return;
        send({ x: i });
        no(cancelled());
      };
      const end = (done) => (value) => {
        signal?.removeEventListener('abort', stop);
        done(value);
      };
      signal?.addEventListener('abort', stop, { once: true });
      pending.set(i, { ok: end(ok), no: end(no) });
      send({ i, m, a });
    });
    settled.id = i;
    return settled;
  };

  const close = (error = new Error('the link closed'), settle = {}) => {
    for (const [i, waiter] of pending) {
      pending.delete(i);
      if (i in settle) waiter.ok(settle[i]);
      else waiter.no(error);
    }
    for (const controller of running.values()) controller.abort();
    if (port.terminate) port.terminate();
    else port.close?.();
  };

  port.onmessage = ({ data, ports }) => {
    if (data.x) return running.get(data.x)?.abort();
    if ('ok' in data) {
      const waiter = pending.get(data.i);
      pending.delete(data.i);
      return data.ok ? waiter?.ok(data.r) : waiter?.no(new Error(data.e));
    }
    const controller = new AbortController();
    if (data.i) running.set(data.i, controller);
    Promise.resolve()
      .then(() => {
        if (typeof table[data.m] !== 'function') throw new Error(`no such call: ${data.m}`);
        return table[data.m].apply({ signal: controller.signal, id: data.i, ports }, data.a);
      })
      .then((r) => ({ ok: true, r }), (error) => ({ ok: false, e: reason(error) }))
      .then((outcome) => data.i && reply({ i: data.i, ...outcome }))
      .finally(() => running.delete(data.i));
  };

  const verbs = (how) => new Proxy({}, { get: (_, name) => (typeof name === 'symbol' || name === 'then' ? undefined : (...args) => how(name, args)) });
  const own = { table, port, call, close, post: verbs((m, a) => send({ m, a })) };
  return new Proxy(own, {
    get: (target, name) => {
      if (name in target) return target[name];
      if (typeof name === 'symbol' || name === 'then') return undefined;
      return (...args) => (isSignal(args.at(-1)) ? call(name, args.slice(0, -1), args.at(-1)) : call(name, args));
    },
  });
};

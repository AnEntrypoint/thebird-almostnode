function abortError(signal) {
  const error = new Error("The operation was aborted", { cause: signal.reason });
  error.name = "AbortError";
  error.code = "ABORT_ERR";
  return error;
}
function delayed(schedule, value, options = {}, cancel = globalThis.clearTimeout) {
  const { signal } = options;
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      cancel(handle);
      reject(abortError(signal));
    };
    const handle = schedule(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    });
    if (options.ref === false) handle?.unref?.();
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
function setTimeout(delay, value, options) {
  return delayed((run) => globalThis.setTimeout(run, delay), value, options);
}
function setImmediate(value, options) {
  return delayed((run) => globalThis.setImmediate(run), value, options, globalThis.clearImmediate);
}
async function* setInterval(delay, value, options = {}) {
  const { signal } = options;
  if (signal?.aborted) throw abortError(signal);
  let due = 0;
  let wake = null;
  const onAbort = () => wake?.();
  const handle = globalThis.setInterval(() => {
    due++;
    wake?.();
  }, delay);
  if (options.ref === false) handle?.unref?.();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    while (true) {
      if (signal?.aborted) throw abortError(signal);
      if (due > 0) {
        due--;
        yield value;
        continue;
      }
      await new Promise((resolve) => {
        wake = resolve;
      });
      wake = null;
    }
  } finally {
    globalThis.clearInterval(handle);
    signal?.removeEventListener("abort", onAbort);
  }
}
const scheduler = {
  wait: (delay, options) => setTimeout(delay, undefined, options),
  yield: () => setImmediate()
};
export { scheduler, setImmediate, setInterval, setTimeout };
export default { scheduler, setImmediate, setInterval, setTimeout };

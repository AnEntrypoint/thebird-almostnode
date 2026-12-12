import { builtinModules } from './engine/index.js';
import { runNodeProgram } from './node-run.js';
import { consoleSink, gmModuleId, gmRunId, plainValue, wrapBody } from './gm-code-source.js';

let counter = 0;

export const runCodeOnEngine = async ({ vfs, cwd = '/workspace', id, body, format = 'cjs', names, call, signal }) => {
  const own = gmModuleId(id);
  const internal = gmRunId(id);
  const sink = consoleSink();
  const known = new Set(names);
  const verb = (name) => (args) => call(name, args ?? {});
  const gm = new Proxy({}, {
    get: (_, key) => (typeof key === 'string' && known.has(key) ? verb(key) : undefined),
    has: (_, key) => typeof key === 'string' && known.has(key),
    ownKeys: () => [...known],
    getOwnPropertyDescriptor: (_, key) => (known.has(key) ? { enumerable: true, configurable: true, value: verb(key) } : undefined),
  });
  let outcome = null;
  const stop = new AbortController();
  signal?.addEventListener('abort', () => stop.abort(), { once: true });
  const finish = (result) => {
    if (outcome === null) outcome = result;
    stop.abort();
  };
  const real = (spec) => builtinModules[spec];
  builtinModules[own] = gm;
  for (const name of known) builtinModules[`${own}/${name}`] = verb(name);
  builtinModules[internal] = {
    console: sink.api,
    done: (value) => {
      try {
        finish({ ok: true, value: plainValue(value) });
      } catch (error) {
        finish({ ok: false, error: String(error?.message ?? error) });
      }
    },
    fail: (error) => finish({ ok: false, error: String(error?.message ?? error) }),
    shadow: (original) => (spec) => {
      if (spec === 'gm') return real(own);
      if (typeof spec === 'string' && spec.startsWith('gm/')) {
        const found = real(`${own}${spec.slice(2)}`);
        if (found === undefined) throw new Error(`Cannot find verb '${spec.slice(3)}'`);
        return found;
      }
      return original(spec);
    },
  };
  const file = `${cwd}/.thebird-run-code-${counter++}.${format === 'esm' ? 'mjs' : 'js'}`;
  try {
    const run = await runNodeProgram({ vfs, file, source: wrapBody({ body, format, id }), cwd, env: {}, signal: stop.signal, keepAlive: () => outcome === null });
    if (outcome === null) finish({ ok: false, error: signal?.aborted ? 'cancelled' : run.stderr.trim() || `the body ended with exit code ${run.exitCode} before it returned` });
  } finally {
    delete builtinModules[own];
    delete builtinModules[internal];
    for (const name of known) delete builtinModules[`${own}/${name}`];
  }
  return { ...outcome, console: sink.text(), console_dropped: sink.dropped() };
};

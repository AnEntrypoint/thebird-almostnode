import { builtinModules } from './engine/index.js';
import { runNodeProgram } from './node-run.js';
import { consoleSink, gmModuleId, gmRunId, plainValue, wrapBody } from 'gm-lib';

let counter = 0;

const RESERVED = new Set(['console', 'require']);
const IDENT = /^[A-Za-z_$][\w$]*$/;

const verbsOf = (names, call) => {
  const verbs = new Map();
  for (const name of names) if (IDENT.test(name) && !RESERVED.has(name)) verbs.set(name, (args) => call(name, args ?? {}));
  verbs.set('call', (name, args) => call(name, args ?? {}));
  return verbs;
};

const bodySource = ({ body, format, id, own, internal, verbs }) => {
  if (format === 'esm') return wrapBody({ body, format, id });
  const params = [...verbs.keys(), 'console', 'require'];
  const args = [...verbs.keys()].map((name) => `require(${JSON.stringify(own)})[${JSON.stringify(name)}]`);
  return `const __gmrun = require(${JSON.stringify(internal)});
((${params.join(', ')}) => (async () => {
${body}
})().then(__gmrun.done, __gmrun.fail))(${[...args, '__gmrun.console', '__gmrun.shadow(require)'].join(', ')});
`;
};

export const runCodeOnEngine = async ({ vfs, cwd = '/workspace', id, body, format = 'cjs', names, call, signal }) => {
  const own = gmModuleId(id);
  const internal = gmRunId(id);
  const sink = consoleSink();
  const verbs = verbsOf(names, call);
  builtinModules[own] = Object.fromEntries(verbs);
  for (const [name, verb] of verbs) builtinModules[`${own}/${name}`] = verb;
  let outcome = null;
  const stop = new AbortController();
  signal?.addEventListener('abort', () => stop.abort(), { once: true });
  const finish = (result) => {
    if (outcome === null) outcome = result;
    stop.abort();
  };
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
    shadow: (original) => original,
  };
  const file = `${cwd}/.thebird-run-code-${counter++}.${format === 'esm' ? 'mjs' : 'js'}`;
  try {
    const source = bodySource({ body, format, id, own, internal, verbs });
    const run = await runNodeProgram({ vfs, file, source, cwd, env: {}, signal: stop.signal, keepAlive: () => outcome === null });
    if (outcome === null) finish({ ok: false, error: signal?.aborted ? 'cancelled' : run.stderr.trim() || `the body ended with exit code ${run.exitCode} before it returned` });
  } finally {
    delete builtinModules[own];
    delete builtinModules[internal];
    for (const name of verbs.keys()) delete builtinModules[`${own}/${name}`];
  }
  return { ...outcome, console: sink.text(), console_dropped: sink.dropped() };
};

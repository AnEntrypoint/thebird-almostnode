import { buildPrompt, runCodeTool } from './prompt.js';
import { createSession } from './session.js';
import { verbAliases, verbCatalog } from './verbs.js';

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const DEFAULT_DEADLINE_MS = 120000;
const MAX_DEADLINE_MS = 3600000;

const show = (value) => {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
};

const cancelled = () => Object.assign(new Error('cancelled'), { name: 'AbortError' });

export const createFx = (call, catalog = verbCatalog(), aliases = verbAliases()) => {
  const fx = {};
  const invoke = (name) => async (args) => {
    const reply = JSON.parse(await call(name, JSON.stringify(args ?? {})));
    if (reply.ok === false) throw new Error(reply.error ?? `${name} failed`);
    return reply.text;
  };
  for (const verb of catalog) fx[verb.name] = invoke(verb.name);
  for (const [alias, name] of Object.entries(aliases)) if (fx[name]) fx[alias] = fx[name];
  fx.verbs = (args) => {
    if (args?.names) return catalog.map((verb) => verb.name);
    if (args?.name !== undefined) {
      const found = catalog.find((verb) => verb.name === args.name);
      if (!found) throw new Error(`unknown verb: ${args.name}`);
      return found;
    }
    return catalog;
  };
  return fx;
};

export const asyncFunctionSandbox = {
  async run({ body, call, catalog, aliases, signal }) {
    const out = [];
    const err = [];
    const line = (sink) => (...args) => sink.push(args.map(show).join(' '));
    const console = { log: line(out), info: line(out), debug: line(out), warn: line(err), error: line(err) };
    const finish = (exitCode, result) => ({ stdout: out.join('\n'), stderr: err.join('\n'), exitCode, result });
    let program;
    try {
      program = new AsyncFunction('console', 'fx', body);
    } catch (error) {
      err.push(`SyntaxError: ${error.message}`);
      return finish(1);
    }
    if (signal?.aborted) throw cancelled();
    let onAbort;
    const aborted = new Promise((_, reject) => {
      onAbort = () => reject(cancelled());
      signal?.addEventListener('abort', onAbort, { once: true });
    });
    try {
      return finish(0, await Promise.race([program(console, createFx(call, catalog, aliases)), aborted]));
    } catch (error) {
      if (signal?.aborted) throw error;
      err.push(`${error?.name ?? 'Error'}: ${error?.message ?? error}`);
      return finish(1);
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  },
};

const lines = (text) => (text ? text.split('\n') : []);

export const runCodeResult = ({ stdout, stderr, exitCode, result }) => {
  const console = lines(stdout);
  if (exitCode) return { ok: false, error: stderr || `exit ${exitCode}`, console, console_dropped: 0 };
  return { ok: true, value: result === undefined ? null : result, console: [...console, ...lines(stderr)], console_dropped: 0 };
};

export const capResult = (result, cap) => {
  const text = JSON.stringify(result);
  if (text.length <= cap) return text;
  return JSON.stringify({ ok: result.ok, truncated: true, dropped_chars: text.length - cap, preview: text.slice(0, cap) });
};

const withDeadline = (promise, ms, abort) => {
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => {
      abort();
      reject(new Error(`run_code exceeded its deadline of ${ms} ms`));
    }, ms);
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
};

const execute = async ({ toolCall, sandbox, call, catalog, aliases, cwd, signal, maxOutput }) => {
  if (toolCall.name !== 'run_code') return { ok: false, error: `unknown tool: ${toolCall.name}; the only tool is run_code`, console: [], console_dropped: 0 };
  let args;
  try {
    args = JSON.parse(toolCall.arguments || '{}');
  } catch {
    return { ok: false, error: 'the arguments of run_code are not valid JSON; send {"body": "..."}', console: [], console_dropped: 0 };
  }
  if (typeof args.body !== 'string') return { ok: false, error: 'run_code needs a string body', console: [], console_dropped: 0 };
  const deadline = Math.min(Math.max(Number(args.deadline_ms) || DEFAULT_DEADLINE_MS, 1), MAX_DEADLINE_MS);
  const own = new AbortController();
  const onAbort = () => own.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const raw = await withDeadline(sandbox.run({ body: args.body, call, catalog, aliases, cwd, signal: own.signal }), deadline, () => own.abort());
    return runCodeResult(raw);
  } catch (failure) {
    if (signal?.aborted) throw failure;
    return { ok: false, error: String(failure?.message ?? failure), console: [], console_dropped: 0 };
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
};

export const runLoop = async ({ prompt, cwd = '/workspace', signal, onEvent = () => {}, sandbox = asyncFunctionSandbox, provider, call, catalog = verbCatalog(), aliases = verbAliases(), session = createSession(), maxSteps = 20, maxOutput = 8000, systemPrompt = buildPrompt({ cwd }) }) => {
  const tools = [runCodeTool(catalog)];
  await session.append({ role: 'user', content: prompt });
  try {
    for (let step = 1; step <= maxSteps; step++) {
      if (signal?.aborted) throw cancelled();
      onEvent({ type: 'step', step });
      const messages = [{ role: 'system', content: systemPrompt }, ...session.view()];
      const reply = await provider.complete({ messages, tools, signal, onDelta: (delta) => onEvent({ type: 'text_delta', step, delta }) });
      const toolCalls = reply.toolCalls ?? [];
      await session.append({
        role: 'assistant',
        content: reply.text ?? '',
        ...(toolCalls.length ? { tool_calls: toolCalls.map((item) => ({ id: item.id, type: 'function', function: { name: item.name, arguments: item.arguments } })) } : {}),
      });
      onEvent({ type: 'assistant', step, text: reply.text ?? '' });
      if (!toolCalls.length) return { status: 'done', text: (reply.text ?? '').trim(), steps: step, sessionId: session.id };
      for (const toolCall of toolCalls) {
        let body = '';
        try {
          body = JSON.parse(toolCall.arguments || '{}').body ?? '';
        } catch {
          body = '';
        }
        onEvent({ type: 'code', step, code: body });
        const result = await execute({ toolCall, sandbox, call, catalog, aliases, cwd, signal, maxOutput });
        const output = capResult(result, maxOutput);
        await session.append({ role: 'tool', tool_call_id: toolCall.id, content: output, observation: true });
        onEvent({ type: 'observation', step, output });
      }
    }
    return { status: 'max_steps', text: `stopped after ${maxSteps} steps`, steps: maxSteps, sessionId: session.id };
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') return { status: 'aborted', text: 'cancelled', steps: 0, sessionId: session.id };
    throw error;
  }
};

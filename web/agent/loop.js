import { buildPrompt } from './prompt.js';
import { createSession } from './session.js';

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const FENCE_OPEN = /```(?:js|javascript)[^\n]*\n/;

export const extractCode = (text) => {
  const open = FENCE_OPEN.exec(text);
  if (!open) return { code: null };
  const start = open.index + open[0].length;
  const end = text.indexOf('```', start);
  if (end < 0) return { code: null, error: 'the ```js block was never closed; send the whole program again inside one closed block' };
  return { code: text.slice(start, end) };
};

const show = (value) => {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
};

const cancelled = () => Object.assign(new Error('cancelled'), { name: 'AbortError' });

export const asyncFunctionSandbox = {
  async run({ source, tools, signal }) {
    const out = [];
    const err = [];
    const line = (sink) => (...args) => sink.push(args.map(show).join(' '));
    const console = { log: line(out), info: line(out), debug: line(out), warn: line(err), error: line(err) };
    const finish = (exitCode, result) => ({ stdout: out.join('\n'), stderr: err.join('\n'), exitCode, result });
    let program;
    try {
      program = new AsyncFunction('console', ...Object.keys(tools), source);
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
      return finish(0, await Promise.race([program(console, ...Object.values(tools)), aborted]));
    } catch (error) {
      if (signal?.aborted) throw error;
      err.push(`${error?.name ?? 'Error'}: ${error?.message ?? error}`);
      return finish(1);
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  },
};

export const observe = ({ stdout, stderr, exitCode, result }, cap) => {
  const parts = [];
  if (stdout) parts.push(stdout);
  if (result !== undefined && result !== null) parts.push(`return: ${show(result)}`);
  if (stderr) parts.push(`stderr:\n${stderr}`);
  if (exitCode) parts.push(`exit ${exitCode}`);
  const text = parts.join('\n') || '(no output)';
  return text.length > cap ? `${text.slice(0, cap)}\n[output cut: ${text.length - cap} more chars]` : text;
};

export const runLoop = async ({ prompt, cwd = '/workspace', signal, onEvent = () => {}, sandbox = asyncFunctionSandbox, provider, tools, session = createSession(), maxSteps = 20, maxOutput = 8000, systemPrompt = buildPrompt({ cwd }) }) => {
  let summary = null;
  const sandboxTools = { ...tools, done: async (text) => { summary = String(text ?? ''); return 'ok'; } };
  await session.append({ role: 'user', content: prompt });
  try {
    for (let step = 1; step <= maxSteps; step++) {
      if (signal?.aborted) throw cancelled();
      onEvent({ type: 'step', step });
      const messages = [{ role: 'system', content: systemPrompt }, ...session.view()];
      const reply = await provider.complete({ messages, signal, onDelta: (delta) => onEvent({ type: 'text_delta', step, delta }) });
      await session.append({ role: 'assistant', content: reply });
      onEvent({ type: 'assistant', step, text: reply });
      const { code, error } = extractCode(reply);
      let output = error;
      if (code === null && !error) return { status: 'done', text: reply.trim(), steps: step, sessionId: session.id };
      if (code !== null) {
        onEvent({ type: 'code', step, code });
        let result;
        try {
          result = await sandbox.run({ source: code, tools: sandboxTools, cwd, signal });
        } catch (failure) {
          if (signal?.aborted) throw failure;
          result = { stderr: `sandbox: ${failure?.message ?? failure}`, exitCode: 1 };
        }
        output = observe(result, maxOutput);
      }
      await session.append({ role: 'user', content: output, observation: true });
      onEvent({ type: 'observation', step, output });
      if (summary !== null) return { status: 'done', text: summary, steps: step, sessionId: session.id };
    }
    return { status: 'max_steps', text: `stopped after ${maxSteps} steps`, steps: maxSteps, sessionId: session.id };
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') return { status: 'aborted', text: 'cancelled', steps: 0, sessionId: session.id };
    throw error;
  }
};

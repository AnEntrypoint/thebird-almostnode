import { BUILTIN_NAMES, runBuiltin } from './builtins.js';
import { registerCommand, runSessionLine, sessionCommands } from './session.js';
import { backgroundSplit } from './shell-split.js';
import { createHeredocCollector } from './shell-heredoc.js';
import { parseScript, tokenize } from './shell-parse.js';

const COMMAND_TIMEOUT_MS = 900000;

const heredocOpen = (src) => {
  try {
    return tokenize(src).some((token) => token.warning);
  } catch {
    return false;
  }
};

const failureOf = (error) => ({ exitCode: error.exitCode ?? 1, stdout: error.stdout ?? `${error.message}\n` });

const registerPageBuiltins = (timeoutMs) => {
  for (const name of BUILTIN_NAMES) {
    registerCommand(name, async (ctx) => {
      const exec = async (command) => {
        const result = await ctx.exec(['bash', '-c', command], { capture: true });
        return { exitCode: result.code, output: result.stdout + result.stderr, stdout: result.stdout, stderr: result.stderr };
      };
      try {
        const output = String((await runBuiltin(name, ctx.argv, { cwd: ctx.cwd, signal: ctx.signal, timeoutMs, exec, stdin: ctx.stdin })) ?? '');
        return output && !output.endsWith('\n') ? `${output}\n` : output;
      } catch (error) {
        return failureOf(error);
      }
    });
  }
};

export const createShell = async ({ cwd = '/workspace', commandTimeoutMs = COMMAND_TIMEOUT_MS } = {}) => {
  registerPageBuiltins(commandTimeoutMs);
  let current = cwd;
  let status = 0;
  const heredocs = createHeredocCollector();
  let quotePending = null;
  let jobCount = 0;
  let abort = new AbortController();
  let running = false;
  let columns = 80;
  let rows = 24;
  const jobs = new Map();

  const envPrefix = () => `export COLUMNS=${columns} LINES=${rows}; `;

  const runForeground = async (command) => {
    const result = await runSessionLine(envPrefix() + command, current, status, { signal: abort.signal });
    current = result.cwd || current;
    status = result.exitCode;
    return { ok: result.exitCode === 0, exitCode: result.exitCode, signal: null, output: result.stdout + result.stderr };
  };

  const startJob = (line) => {
    jobCount += 1;
    const id = jobCount;
    const job = { id, command: line, state: 'running', exitCode: null, output: '' };
    jobs.set(id, job);
    job.done = runForeground(line).then((result) => {
      job.state = 'done';
      job.exitCode = result.exitCode;
      job.output = result.output;
    }, (error) => {
      job.state = 'done';
      job.exitCode = 1;
      job.output = String(error?.message ?? error);
    });
    return id;
  };

  const builtinsForJobs = {
    jobs: () => [...jobs.values()].map((job) => `[${job.id}] ${job.state === 'running' ? 'Running' : 'Done'}\t${job.command}\n`).join(''),
    wait: async (ids) => {
      const targets = ids.length ? ids.map(Number) : [...jobs.keys()];
      for (const id of targets) await jobs.get(id)?.done;
      let out = '';
      for (const id of targets) {
        const job = jobs.get(id);
        if (!job) continue;
        out += job.output;
        status = job.exitCode;
      }
      return out;
    },
  };

  return {
    async run(command, options = {}) {
      const lines = command.endsWith('\n') ? command.slice(0, -1).split('\n') : command.split('\n');
      if (lines.length === 1) return this.runOne(command, options);
      let whole = true;
      try { parseScript(command, 1); } catch { whole = false; }
      if (whole) return this.runOne(command, { ...options, whole: true });
      let output = '';
      let last = { ok: true, exitCode: 0, signal: null, output: '' };
      for (const line of lines) {
        last = await this.runOne(line, options);
        output += last.output ?? '';
      }
      return { ...last, output };
    },
    async runOne(command, { onOutput, whole = false } = {}) {
      const step = whole ? { status: 'none' } : heredocs.feed(command);
      if (step.status === 'open') return { ok: true, exitCode: 0, signal: null, output: '' };
      let text = command;
      if (step.status === 'complete') {
        text = step.text;
        quotePending = null;
      } else {
        text = quotePending === null ? command : `${quotePending}${command}\n`;
        if (!whole && heredocOpen(text)) {
          quotePending = `${text}\n`;
          return { ok: true, exitCode: 0, signal: null, output: '' };
        }
        quotePending = null;
      }
      const split = backgroundSplit(text);
      running = true;
      abort = new AbortController();
      try {
        if (split.background !== null) {
          const id = startJob(split.background);
          if (split.foreground.trim() === '') return { ok: true, exitCode: 0, signal: null, output: `[${id}] started\n` };
          const foreground = await runForeground(split.foreground);
          return { ...foreground, output: foreground.output + `[${id}] started\n` };
        }
        const words = text.trim().split(/\s+/);
        if (words[0] === 'jobs') return { ok: true, exitCode: 0, signal: null, output: builtinsForJobs.jobs() };
        if (words[0] === 'wait') {
          const output = await builtinsForJobs.wait(words.slice(1));
          return { ok: true, exitCode: status, signal: null, output };
        }
        const result = await runForeground(text);
        return result;
      } finally {
        running = false;
      }
    },
    async cancel() {
      heredocs.reset();
      quotePending = null;
      if (!running) return;
      abort.abort();
    },
    resize({ cols, rows: nextRows }) {
      columns = cols;
      rows = nextRows;
    },
    cwd() {
      return current;
    },
    commands() {
      return [...new Set([...BUILTIN_NAMES, ...sessionCommands(), 'jobs', 'wait'])].sort();
    },
  };
};

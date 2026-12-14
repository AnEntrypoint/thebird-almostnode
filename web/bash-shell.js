import { BUILTIN_NAMES, runBuiltin } from './builtins.js';
import { createEngine } from './node-engine.js';
import { backgroundSplit, splitSegments, splitTop } from './shell-split.js';
import { createHeredocCollector } from './shell-heredoc.js';
import { parseScript, tokenize } from './shell-parse.js';
import { statSync } from './shims/fs.js';
import { posix } from 'gm-lib';

const ENGINE_COMMANDS = new Set(['node', 'npm', 'npx', 'qjs']);

const heredocOpen = (src) => {
  try {
    return tokenize(src).some((token) => token.warning);
  } catch {
    return false;
  }
};

const empty = { ok: true, exitCode: 0, signal: null, output: '' };

export const createShell = async ({ cwd = '/workspace', commandTimeoutMs } = {}) => {
  let status = 0;
  const heredocs = createHeredocCollector();
  let quotePending = null;
  let jobCount = 0;
  let call = 0;
  let abort = new AbortController();
  let running = false;
  let columns = 80;
  let rows = 24;
  const jobs = new Map();
  let engine = null;

  const pageRunners = Object.fromEntries(BUILTIN_NAMES.filter((name) => !ENGINE_COMMANDS.has(name)).map((name) => [
    name,
    (argv, context) => runBuiltin(name, argv, { cwd: context.cwd, signal: context.signal ?? abort.signal, timeoutMs: commandTimeoutMs, stdin: context.stdin }),
  ]));
  engine = createEngine({ cwd, builtins: pageRunners, extraNames: BUILTIN_NAMES, env: { COLUMNS: String(columns), LINES: String(rows) } });
  await engine.ready();

  const COMPOUND = /(^|[;&|(]\s*)(for|while|until|if|case|select|function)\b|\{/;

  const runLine = async (executor, command, last, controller = abort) => {
    let timedOut = false;
    const timer = commandTimeoutMs ? setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, Math.min(commandTimeoutMs, 2147483647)) : null;
    let result;
    try {
      result = await executor.exec(command, { signal: controller.signal, status: last, env: { COLUMNS: String(columns), LINES: String(rows) } });
    } finally {
      clearTimeout(timer);
    }
    const text = result.stdout + result.stderr;
    const then = (message) => `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${message}\n`;
    if (timedOut) return { exitCode: 124, output: then(`error: resource limit exceeded: execution timeout (${commandTimeoutMs / 1000}s)`) };
    if (!controller.signal.aborted) return { exitCode: result.exitCode, output: text };
    return { exitCode: 130, output: text.includes('cancelled') ? text : then('cancelled') };
  };

  const runForeground = async (command) => {
    const result = await runLine(engine, command, status);
    status = result.exitCode;
    return { ok: result.exitCode === 0, exitCode: result.exitCode, signal: null, output: result.output };
  };

  const spawnLine = (line) => {
    const executor = engine.fork();
    const own = new AbortController();
    const done = executor.ready().then(() => runLine(executor, line, 0, own));
    return { done, kill: () => own.abort() };
  };

  const startJob = (line) => {
    jobCount += 1;
    const id = jobCount;
    const job = { id, command: line, call, state: 'running', exitCode: null, output: '' };
    jobs.set(id, job);
    const spawned = spawnLine(line);
    job.kill = spawned.kill;
    job.done = spawned.done.then((result) => {
      job.state = 'done';
      job.exitCode = result.exitCode;
      job.reaped = result.exitCode === 124;
      job.output = job.reaped ? '' : result.output;
    }, (error) => {
      job.state = 'done';
      job.exitCode = 1;
      job.output = String(error?.message ?? error);
    });
    return id;
  };

  const drainJobs = () => {
    let out = '';
    for (const job of jobs.values()) {
      if (job.state === 'running' || job.delivered) continue;
      job.delivered = true;
      out += job.reaped ? `[${job.id}] reaped at its deadline\t${job.command}\n` : job.output;
    }
    return out;
  };

  const pendingJobs = () => [...jobs.values()].some((job) => !job.delivered);

  const jobBuiltins = {
    jobs: () => {
      const listing = [...jobs.values()].map((job) => `[${job.id}] ${job.state === 'running' ? 'Running' : 'Done'}\t${job.command}\n`).join('');
      for (const [id, job] of jobs) if (job.state !== 'running') jobs.delete(id);
      return listing;
    },
    wait: async (ids) => {
      const targets = ids.length ? ids.map((id) => Number(id.replace('%', ''))) : [...jobs.keys()];
      for (const id of targets) await jobs.get(id)?.done;
      let out = '';
      for (const id of targets) {
        const job = jobs.get(id);
        if (!job) continue;
        if (!job.delivered) out += job.reaped ? `[${job.id}] reaped at its deadline\t${job.command}\n` : job.output;
        status = job.exitCode;
        jobs.delete(id);
      }
      return out;
    },
  };

  const changeDir = (arg) => {
    const next = posix.resolve(engine.cwd(), arg);
    const info = statSync(next, { throwIfNoEntry: false });
    if (!info) throw new Error(`cd: ${arg}: No such file or directory`);
    if (!info.isDirectory()) throw new Error(`cd: ${arg}: Not a directory`);
    engine.setCwd(next);
  };

  const runText = async (text) => {
    const sequence = text.includes('<<') ? [] : splitTop(text, ['&&', '||', '&', ';']);
    const at = sequence.findIndex((part, index) => part.op === '&' && sequence.slice(index).some((later) => later.text.trim() !== ''));
    if (at > 0 && sequence.every((part) => part.op !== '&&' && part.op !== '||')) {
      const joined = (parts) => parts.map((part, index) => (index === 0 ? '' : part.op) + part.text).join('');
      const before = joined(sequence.slice(0, at - 1));
      const foreground = before.trim() === '' ? { ...empty, output: '' } : await runForeground(before);
      const id = startJob(sequence[at - 1].text.trim());
      const tail = await runText(joined(sequence.slice(at)).replace(/^&/, ''));
      return { ...tail, output: `${foreground.output}[${id}] started\n${tail.output ?? ''}` };
    }
    const steps = text.includes('<<') ? [] : splitTop(text, ['&&', '||', ';']);
    if (steps.length > 1 && steps.every((step) => step.op === null || step.op === ';') && ((pendingJobs() && !COMPOUND.test(text)) || steps.some((step) => /^\s*(jobs|wait)([ \t]+[%\d]+)*[ \t]*$/.test(step.text)))) {
      let output = '';
      let last = { ...empty };
      for (const step of steps) {
        if (step.text.trim() === '') continue;
        last = await runText(step.text);
        output += (last.output ?? '') + drainJobs();
      }
      return { ...last, output };
    }
    const split = backgroundSplit(text);
    if (split.background !== null) {
      const id = startJob(split.background);
      if (split.foreground.trim() === '') return { ...empty, output: `[${id}] started\n` };
      const foreground = await runForeground(split.foreground);
      return { ...foreground, output: `${foreground.output}[${id}] started\n` };
    }
    const words = text.trim().split(/\s+/);
    const control = /^\s*(jobs|wait)((?:[ \t]+[%\d]+)*)[ \t]*(?:;[ \t]*([\s\S]*))?$/.exec(text);
    if (control) {
      const [, name, operands, rest] = control;
      const output = name === 'jobs' ? jobBuiltins.jobs() : await jobBuiltins.wait(operands.split(/\s+/).filter(Boolean));
      if (rest === undefined || rest.trim() === '') return { ...empty, exitCode: name === 'wait' ? status : 0, output };
      const tail = await runForeground(rest);
      return { ...tail, output: output + tail.output };
    }
    if (words[0] === 'cd' && words.length <= 2 && splitSegments(text).length === 1) {
      try {
        changeDir(words[1] ?? '/workspace');
        status = 0;
        return { ...empty };
      } catch (error) {
        status = 1;
        return { ok: false, exitCode: 1, signal: null, output: `${error.message}\n` };
      }
    }
    return await runForeground(text);
  };

  return {
    async run(command, options = {}) {
      call += 1;
      const lines = command.endsWith('\n') ? command.slice(0, -1).split('\n') : command.split('\n');
      if (lines.length === 1) return this.runOne(command, options);
      let whole = true;
      try {
        parseScript(command, 1);
      } catch {
        whole = false;
      }
      if (whole) return this.runOne(command, { ...options, whole: true });
      let output = '';
      let last = { ...empty };
      for (const line of lines) {
        last = await this.runOne(line, options);
        output += last.output ?? '';
      }
      return { ...last, output };
    },
    async runOne(command, { whole = false } = {}) {
      const step = whole ? { status: 'none' } : heredocs.feed(command);
      if (step.status === 'open') return { ...empty };
      let text = command;
      if (step.status === 'complete') {
        text = step.text;
        quotePending = null;
      } else {
        text = quotePending === null ? command : `${quotePending}${command}\n`;
        if (!whole && heredocOpen(text)) {
          quotePending = `${text}\n`;
          return { ...empty };
        }
        quotePending = null;
      }
      running = true;
      abort = new AbortController();
      try {
        const result = await runText(text);
        const interrupted = abort.signal.aborted && result.ok !== false;
        const outcome = interrupted ? { ...result, ok: false, exitCode: 130, output: `${result.output ?? ''}cancelled\n` } : result;
        const late = drainJobs();
        return late === '' ? outcome : { ...outcome, output: (outcome.output ?? '') + late };
      } finally {
        running = false;
      }
    },
    async cancel() {
      heredocs.reset();
      quotePending = null;
      if (!running) return;
      abort.abort();
      for (const job of jobs.values()) {
        if (job.call !== call || job.state !== 'running') continue;
        job.delivered = true;
        job.kill();
        job.done.then(() => jobs.delete(job.id));
      }
    },
    spawn: spawnLine,
    resize({ cols, rows: nextRows }) {
      columns = cols;
      rows = nextRows;
    },
    cwd() {
      return engine.cwd();
    },
    commands() {
      return [...new Set([...BUILTIN_NAMES, ...engine.commands(), 'jobs', 'wait'])].sort();
    },
    engine,
  };
};

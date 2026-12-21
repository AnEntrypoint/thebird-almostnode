import { BUILTIN_NAMES, runBuiltin } from './builtins.js';
import { createEngine } from './node-engine.js';
import { SETTLE_MS, createRun } from './shell-wrap.js';
import { backgroundSplit, needsExpansion, splitSegments, splitTop } from './shell-split.js';
import { createHeredocCollector } from './shell-heredoc.js';
import { JOB_PID_BASE } from './shell-jobs.js';
import { SIGNAL_LISTING } from './shell-trap.js';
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
  let lastPid = null;
  let call = 0;
  let abort = new AbortController();
  let running = false;
  let stops = [];
  let columns = 80;
  let rows = 24;
  const jobs = new Map();
  const reaped = new Map();
  let engine = null;

  const pageRunners = Object.fromEntries(BUILTIN_NAMES.filter((name) => !ENGINE_COMMANDS.has(name)).map((name) => [
    name,
    (argv, context) => runBuiltin(name, argv, { cwd: context.cwd, signal: context.signal ?? abort.signal, timeoutMs: commandTimeoutMs, stdin: context.stdin, exec: context.exec, env: context.env }),
  ]));
  engine = createEngine({ cwd, builtins: pageRunners, extraNames: BUILTIN_NAMES, env: { COLUMNS: String(columns), LINES: String(rows) }, jobs: { lastPid: () => lastPid, control: (name, operands) => jobControl(name, operands) } });
  await engine.ready();

  const COMPOUND = /(?:^|[;&|(\n])\s*(?:for|while|until|if|case|select|function)\b|\{/;
  const CONTROL_STEP = /^\s*(jobs|wait|kill)([ \t]+-?[%\w]+)*[ \t]*$/;
  const statementText = (statement) => statement.sourceText;
  const definesFunction = (statement) => statement.pipelines.length === 1 && statement.pipelines[0].commands.length === 1 && statement.pipelines[0].commands[0].type === 'FunctionDef';

  const runLine = async (executor, command, last, controller = abort, run) => {
    let timedOut = false;
    const timer = commandTimeoutMs ? setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, Math.min(commandTimeoutMs, 2147483647)) : null;
    let result;
    try {
      result = await executor.exec(command, { signal: controller.signal, status: last, run, env: { COLUMNS: String(columns), LINES: String(rows) } });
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
    const run = createRun(abort.signal);
    const result = await runLine(engine, command, status, abort, run);
    if (run.aborted) stops.push({ children: run.cancelled, settle: async () => run.settle() });
    status = result.exitCode;
    return { ok: result.exitCode === 0, exitCode: result.exitCode, signal: null, output: result.output };
  };

  const noun = (count) => `${count} running ${count === 1 ? 'command' : 'commands'}`;

  const stopNote = ({ children, settled, running }, owner = 'job') => (settled
    ? `[killed: ${children === 0 ? 'nothing was running' : `stopped ${noun(children)}`}; nothing this ${owner} started is still running]\n`
    : `[killed: ${running.join(', ')} did not confirm it stopped within ${SETTLE_MS / 1000}s and may still be running; check its files before trusting them]\n`);

  const spawnLine = (line) => {
    const executor = engine.fork();
    const own = new AbortController();
    const run = createRun(own.signal);
    const job = { finished: false, killed: false, children: 0 };
    const finished = executor.ready().then(() => runLine(executor, line, 0, own, run));
    const done = finished.then(async (result) => {
      job.finished = true;
      if (!job.killed) return result;
      const outcome = await run.settle();
      return { ...result, output: result.output + stopNote({ children: job.children, ...outcome }) };
    }, (error) => {
      job.finished = true;
      throw error;
    });
    return {
      done,
      kill: () => {
        if (job.finished || job.killed) return { killed: false, children: job.children };
        job.killed = true;
        own.abort();
        job.children = run.cancelled;
        return { killed: true, children: job.children };
      },
      settle: async (ms) => {
        const outcome = await run.settle(ms);
        return { settled: outcome.settled, children: job.children, unconfirmed: outcome.running };
      },
    };
  };

  const startJob = (line, shown = line) => {
    if (abort.signal.aborted) return null;
    jobCount += 1;
    const id = jobCount;
    lastPid = JOB_PID_BASE + id;
    const job = { id, pid: lastPid, command: shown, call, state: 'running', exitCode: null, output: '' };
    jobs.set(id, job);
    const spawned = spawnLine(line);
    job.kill = spawned.kill;
    job.settle = spawned.settle;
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

  const startedLine = (id) => (id === null ? '' : `[${id}] started\n`);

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
    jobs: (operands = []) => {
      const pidsOnly = operands.some((operand) => /^-\w*p/.test(operand));
      const withPids = operands.some((operand) => /^-\w*l/.test(operand));
      const listing = [...jobs.values()].map((job) => (pidsOnly ? `${job.pid}\n` : `[${job.id}] ${withPids ? `${job.pid} ` : ''}${job.state === 'running' ? 'Running' : 'Done'}\t${job.command}\n`)).join('');
      for (const [id, job] of jobs) if (job.state !== 'running') jobs.delete(id);
      return listing;
    },
    kill: (operands) => {
      if (operands.some((operand) => operand === '-l' || operand === '-L')) return { output: SIGNAL_LISTING, exitCode: 0 };
      const ids = operands.filter((operand, at) => !operand.startsWith('-') && operands[at - 1] !== '-s' && operands[at - 1] !== '-n');
      if (ids.length === 0) return { output: 'kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n', exitCode: 2 };
      let output = '';
      let exitCode = 0;
      for (const operand of ids) {
        const byJob = /^%(\d+)$/.exec(operand);
        const job = byJob ? jobs.get(Number(byJob[1])) : [...jobs.values()].find((entry) => String(entry.pid) === operand);
        if (!job) {
          output += byJob ? `bash: kill: ${operand}: no such job\n` : /^\d+$/.test(operand) ? `bash: kill: (${operand}) - No such process\n` : `bash: kill: ${operand}: arguments must be process or job IDs\n`;
          exitCode = 1;
        } else if (job.state === 'running') job.kill();
      }
      return { output, exitCode };
    },
    wait: async (operands) => {
      const flags = operands.filter((operand) => /^-[fn]+$/.test(operand));
      const named = operands.filter((operand) => !flags.includes(operand) && operand !== '--');
      const next = flags.some((flag) => flag.includes('n'));
      let stderr = '';
      let exitCode = 0;
      const targets = [];
      for (const operand of named) {
        const byJob = /^%(\d+)$/.exec(operand);
        const job = byJob ? jobs.get(Number(byJob[1])) : /^\d+$/.test(operand) ? [...jobs.values()].find((entry) => entry.pid === Number(operand)) : undefined;
        if (job) targets.push({ job, operand });
        else if (reaped.has(operand)) targets.push({ job: null, operand, exitCode: reaped.get(operand) });
        else if (operand !== '0') {
          stderr += byJob ? `bash: wait: ${operand}: no such job\n` : /^\d+$/.test(operand) ? `bash: wait: pid ${operand} is not a child of this shell\n` : `bash: wait: \`${operand}': not a pid or valid job spec\n`;
          targets.push({ job: null, operand });
        }
      }
      const pending = named.length ? targets.filter((target) => target.job) : [...jobs.values()].map((job) => ({ job, operand: `%${job.id}` }));
      const chosen = next && pending.length ? [await Promise.race(pending.map((target) => target.job.done.then(() => target)))] : pending;
      if (!next) await Promise.all(chosen.map((target) => target.job.done));
      let stdout = '';
      for (const { job } of chosen) {
        if (!job.delivered) stdout += job.reaped ? `[${job.id}] reaped at its deadline\t${job.command}\n` : job.output;
        job.delivered = true;
        jobs.delete(job.id);
        reaped.set(String(job.pid), job.exitCode);
      }
      const statuses = named.length ? targets.map((target) => (target.job ? target.job.exitCode : target.exitCode ?? 127)) : next ? chosen.map((target) => target.job.exitCode) : [0];
      exitCode = statuses.at(-1) ?? exitCode;
      status = exitCode;
      return { stdout, stderr, exitCode };
    },
  };

  const jobControl = async (name, operands) => {
    if (name === 'wait') return jobBuiltins.wait(operands);
    if (name === 'jobs') return { stdout: jobBuiltins.jobs(operands), stderr: '', exitCode: 0 };
    const { output, exitCode } = jobBuiltins.kill(operands);
    return exitCode === 0 ? { stdout: output, stderr: '', exitCode } : { stdout: '', stderr: output, exitCode };
  };

  const changeDir = (arg) => {
    const next = posix.resolve(engine.cwd(), arg);
    const info = statSync(next, { throwIfNoEntry: false });
    if (!info) throw new Error(`cd: ${arg}: No such file or directory`);
    if (!info.isDirectory()) throw new Error(`cd: ${arg}: Not a directory`);
    engine.setCwd(next);
  };

  const runText = async (text) => {
    const statements = text.includes('<<') ? null : engine.statements(text);
    if (statements === null) return runSplitText(text);
    const at = statements.findIndex((statement) => statement.background);
    if (at >= 0) {
      const head = statements.slice(0, at);
      const definitions = head.filter(definesFunction).map(statementText);
      const foreground = head.length === 0 ? { ...empty, output: '' } : await runForeground(head.map(statementText).join('\n'));
      const job = statementText(statements[at]).replace(/\s*&\s*$/, '');
      const id = startJob([...definitions, job].join('\n'), job);
      const rest = statements.slice(at + 1);
      if (rest.length === 0) return { ...empty, output: `${foreground.output}${startedLine(id)}` };
      const tail = await runText([...definitions, ...rest.map(statementText)].join('\n'));
      return { ...tail, output: `${foreground.output}${startedLine(id)}${tail.output ?? ''}` };
    }
    if (statements.length > 1 && ((pendingJobs() && !COMPOUND.test(text)) || statements.some((statement) => CONTROL_STEP.test(statementText(statement))))) {
      let output = '';
      let last = { ...empty };
      for (const statement of statements) {
        if (abort.signal.aborted) continue;
        last = await runText(statementText(statement));
        output += (last.output ?? '') + drainJobs();
      }
      return { ...last, output };
    }
    return runSingle(text);
  };

  const runSplitText = async (text) => {
    const sequence = text.includes('<<') ? [] : splitTop(text, ['&&', '||', '&', ';']);
    const at = sequence.findIndex((part, index) => part.op === '&' && sequence.slice(index).some((later) => later.text.trim() !== ''));
    if (at > 0 && sequence.every((part) => part.op !== '&&' && part.op !== '||')) {
      const joined = (parts) => parts.map((part, index) => (index === 0 ? '' : part.op) + part.text).join('');
      const before = joined(sequence.slice(0, at - 1));
      const foreground = before.trim() === '' ? { ...empty, output: '' } : await runForeground(before);
      const id = startJob(sequence[at - 1].text.trim());
      const tail = await runText(joined(sequence.slice(at)).replace(/^&/, ''));
      return { ...tail, output: `${foreground.output}${startedLine(id)}${tail.output ?? ''}` };
    }
    const steps = text.includes('<<') ? [] : splitTop(text, ['&&', '||', ';']);
    if (steps.length > 1 && steps.every((step) => step.op === null || step.op === ';') && ((pendingJobs() && !COMPOUND.test(text)) || steps.some((step) => CONTROL_STEP.test(step.text)))) {
      let output = '';
      let last = { ...empty };
      for (const step of steps) {
        if (step.text.trim() === '' || abort.signal.aborted) continue;
        last = await runText(step.text);
        output += (last.output ?? '') + drainJobs();
      }
      return { ...last, output };
    }
    const split = backgroundSplit(text);
    if (split.background !== null) {
      const id = startJob(split.background);
      if (split.foreground.trim() === '') return { ...empty, output: startedLine(id) };
      const foreground = await runForeground(split.foreground);
      return { ...foreground, output: `${foreground.output}${startedLine(id)}` };
    }
    return runSingle(text);
  };

  const runSingle = async (text) => {
    const words = text.trim().split(/\s+/);
    const control = /^\s*(jobs|wait|kill)((?:[ \t]+-?[%\w]+)*)[ \t]*(?:;[ \t]*([\s\S]*))?$/.exec(text);
    if (control) {
      const [, name, operands, rest] = control;
      const given = operands.split(/\s+/).filter(Boolean);
      const killed = name === 'kill' ? jobBuiltins.kill(given) : null;
      const waited = name === 'wait' ? await jobBuiltins.wait(given) : null;
      const output = killed ? killed.output : waited ? waited.stdout + waited.stderr : jobBuiltins.jobs(given);
      const code = killed ? killed.exitCode : waited ? waited.exitCode : 0;
      if (rest === undefined || rest.trim() === '') return { ...empty, ok: code === 0, exitCode: code, output };
      const tail = await runForeground(rest);
      return { ...tail, output: output + tail.output };
    }
    if (words[0] === 'cd' && words.length <= 2 && !needsExpansion(words[1] ?? '') && splitSegments(text).length === 1) {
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

  const runStep = async (command, { whole = false } = {}) => {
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
    const result = await runText(text);
    const interrupted = abort.signal.aborted && result.ok !== false;
    const outcome = interrupted ? { ...result, ok: false, exitCode: 130, output: `${result.output ?? ''}cancelled\n` } : result;
    const late = drainJobs();
    return late === '' ? outcome : { ...outcome, output: (outcome.output ?? '') + late };
  };

  const withStopNote = async (result) => {
    const outcomes = await Promise.all(stops.map((stop) => stop.settle()));
    const unconfirmed = outcomes.flatMap((outcome) => outcome.running);
    const note = stopNote({ children: stops.reduce((sum, stop) => sum + stop.children, 0), settled: unconfirmed.length === 0, running: unconfirmed }, 'call');
    const output = result.output ?? '';
    return { ...result, output: `${output}${output === '' || output.endsWith('\n') ? '' : '\n'}${note}` };
  };

  const inCall = async (work) => {
    const own = !running;
    if (own) {
      running = true;
      abort = new AbortController();
      stops = [];
    }
    try {
      const result = await work();
      return own && abort.signal.aborted ? await withStopNote(result) : result;
    } finally {
      if (own) running = false;
    }
  };

  return {
    async run(command, options = {}) {
      call += 1;
      return inCall(async () => {
        const lines = command.endsWith('\n') ? command.slice(0, -1).split('\n') : command.split('\n');
        if (lines.length === 1) return runStep(command, options);
        let whole = engine.statements(command) !== null;
        if (!whole) {
          try {
            parseScript(command, 1);
            whole = true;
          } catch {
            whole = false;
          }
        }
        if (whole) return runStep(command, { ...options, whole: true });
        let output = '';
        let last = { ...empty };
        for (const line of lines) {
          if (abort.signal.aborted) break;
          last = await runStep(line, options);
          output += last.output ?? '';
        }
        return { ...last, output };
      });
    },
    runOne: (command, options) => inCall(() => runStep(command, options)),
    async cancel() {
      heredocs.reset();
      quotePending = null;
      if (!running) return;
      abort.abort();
      for (const job of jobs.values()) {
        if (job.call !== call || job.state !== 'running') continue;
        job.delivered = true;
        const sent = job.kill();
        if (sent.killed) stops.push({ children: sent.children, settle: async () => ({ running: (await job.settle()).unconfirmed }) });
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
      return [...new Set([...BUILTIN_NAMES, ...engine.commands(), 'jobs', 'wait', 'kill'])].sort();
    },
    engine,
  };
};

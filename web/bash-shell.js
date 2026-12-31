import { BUILTIN_NAMES, runBuiltin } from './builtins.js';
import { createEngine } from './node-engine.js';
import { SETTLE_MS, createRun } from './shell-wrap.js';
import { needsExpansion, splitSegments } from './shell-split.js';
import { createHeredocCollector } from './shell-heredoc.js';
import { JOB_PID_BASE, TOP_SCOPE } from './shell-jobs.js';
import { SIGNAL_LISTING, signalLabel, signalNumber } from './shell-trap.js';
import { parseScript, tokenize } from './shell-parse.js';
import { statSync } from './shims/fs.js';
import { createCarried, rcScript } from './shell-rc.js';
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

export const createShell = async ({ cwd = '/workspace', commandTimeoutMs, terminal = false } = {}) => {
  let status = 0;
  const heredocs = createHeredocCollector();
  let quotePending = null;
  let jobCount = 0;
  let call = 0;
  const live = new Set();
  let latest = null;
  let columns = 80;
  let rows = 24;
  const jobs = new Map();
  const reaped = new Map();
  let engine = null;
  const jobListeners = new Set();
  const jobsChanged = () => {
    for (const listener of jobListeners) listener();
  };

  const pageRunners = Object.fromEntries(BUILTIN_NAMES.filter((name) => !ENGINE_COMMANDS.has(name)).map((name) => [
    name,
    (argv, context) => runBuiltin(name, argv, { cwd: context.cwd, signal: context.signal ?? latest?.abort.signal, timeoutMs: commandTimeoutMs, stdin: context.stdin, piped: context.piped, exec: context.exec, env: context.env }),
  ]));
  engine = createEngine({ cwd, builtins: pageRunners, extraNames: BUILTIN_NAMES, env: { COLUMNS: String(columns), LINES: String(rows) }, jobs: { start: (spec) => startJob(spec), control: (name, scope, operands) => jobControl(name, scope, operands) }, carried: terminal ? createCarried((text) => engine.statements(text)) : null });
  await engine.ready();


  const runLine = async (executor, command, last, controller, run, attached = true) => {
    let timedOut = false;
    const timer = commandTimeoutMs ? setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, Math.min(commandTimeoutMs, 2147483647)) : null;
    let result;
    try {
      result = await executor.exec(command, { signal: controller.signal, status: last, run, env: { COLUMNS: String(columns), LINES: String(rows), ...(terminal && { THEBIRD_TERMINAL: attached ? '1' : '' }) } });
    } finally {
      clearTimeout(timer);
    }
    const text = result.stdout + result.stderr;
    const then = (message) => `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${message}\n`;
    if (timedOut) return { exitCode: 124, output: then(`error: resource limit exceeded: execution timeout (${commandTimeoutMs / 1000}s)`) };
    if (!controller.signal.aborted) return { exitCode: result.exitCode, output: text };
    return { exitCode: 130, output: text.includes('cancelled') ? text : then('cancelled') };
  };

  const runForeground = async (command, record) => {
    const run = createRun(record.abort.signal);
    run.owner = record;
    const result = await runLine(engine, command, status, record.abort, run);
    if (run.aborted) record.stops.push({ children: run.cancelled, settle: async () => run.settle() });
    status = result.exitCode;
    return { ok: result.exitCode === 0, exitCode: result.exitCode, signal: null, output: record.notices.splice(0).join('') + result.output };
  };

  const noun = (count) => `${count} running ${count === 1 ? 'command' : 'commands'}`;

  const stopNote = ({ children, settled, running }, owner = 'job') => (settled
    ? `[killed: ${children === 0 ? 'nothing was running' : `stopped ${noun(children)}`}; nothing this ${owner} started is still running]\n`
    : `[killed: ${running.join(', ')} did not confirm it stopped within ${SETTLE_MS / 1000}s and may still be running; check its files before trusting them]\n`);

  const spawnLine = (line, at) => {
    const executor = engine.fork(at);
    const own = new AbortController();
    const run = createRun(own.signal);
    const job = { finished: false, killed: false, children: 0 };
    const finished = executor.ready().then(() => runLine(executor, line, 0, own, run, false));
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
      run,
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

  const startJob = ({ scope, text, definitions, cwd: where, env, parent }) => {
    const owner = parent ? parent.owner : latest;
    if (owner?.abort.signal.aborted || parent?.aborted) return null;
    jobCount += 1;
    const id = jobCount;
    const job = { id, pid: JOB_PID_BASE + id, scope, command: text, call: owner?.number, state: 'running', exitCode: null, output: '', signal: null, children: [] };
    jobs.set(id, job);
    if (scope === TOP_SCOPE) owner?.notices.push(`[${id}] started\n`);
    queueMicrotask(jobsChanged);
    const spawned = spawnLine([...definitions, text].join('\n'), { cwd: where, env });
    spawned.run.owner = owner;
    job.run = spawned.run;
    job.settle = spawned.settle;
    job.kill = () => {
      for (const child of job.children) {
        child.delivered = true;
        child.kill();
      }
      return spawned.kill();
    };
    [...jobs.values()].find((owner) => owner.run === parent)?.children.push(job);
    if (scope !== TOP_SCOPE) {
      parent?.stopped?.then(() => {
        job.delivered = true;
        job.kill();
      });
    }
    job.done = spawned.done.then(async (result) => {
      await Promise.all(job.children.map((child) => child.done));
      job.state = 'done';
      job.exitCode = job.signal === null ? result.exitCode : 128 + job.signal;
      job.reaped = result.exitCode === 124;
      job.output = job.reaped ? '' : result.output + job.children.filter((child) => !child.delivered).map(deliver).join('');
    }, (error) => {
      job.state = 'done';
      job.exitCode = 1;
      job.output = String(error?.message ?? error);
    }).finally(jobsChanged);
    return job;
  };

  const deliver = (job) => {
    const out = job.delivered ? '' : job.reaped ? `[${job.id}] reaped at its deadline\t${job.command}\n` : job.output;
    job.delivered = true;
    if (job.state === 'done' && job.scope !== TOP_SCOPE) {
      jobs.delete(job.id);
      reaped.set(String(job.pid), job.exitCode);
    }
    return out;
  };

  const drainJobs = () => [...jobs.values()].filter((job) => job.state !== 'running' && !job.delivered).map(deliver).join('');

  const findJob = (operand, scope) => {
    const current = /^%[%+-]?$/.exec(operand);
    if (current) return [...jobs.values()].filter((job) => job.scope === scope).at(operand === '%-' ? -2 : -1);
    const byJob = /^%(\d+)$/.exec(operand);
    if (byJob) return jobs.get(Number(byJob[1]));
    return /^\d+$/.test(operand) ? [...jobs.values()].find((entry) => entry.pid === Number(operand)) : undefined;
  };

  const jobState = (job) => (job.state === 'running' ? 'Running' : job.signal !== null ? signalLabel(job.signal) : job.exitCode === 0 ? 'Done' : `Exit ${job.exitCode}`);

  const jobBuiltins = {
    jobs: (scope, operands = []) => {
      const pidsOnly = operands.some((operand) => /^-\w*p/.test(operand));
      const withPids = operands.some((operand) => /^-\w*l/.test(operand));
      const listed = [...jobs.values()].filter((job) => job.scope === scope);
      const marks = new Map([[listed.at(-1)?.id, '+'], [listed.at(-2)?.id, '-']]);
      const listing = listed.map((job) => (pidsOnly ? `${job.pid}\n` : `[${job.id}]${marks.get(job.id) ?? ' '} ${withPids ? `${job.pid} ` : ' '}${jobState(job).padEnd(24)}${job.command}${job.state === 'running' ? ' &' : ''}\n`)).join('');
      for (const job of listed) {
        if (job.state === 'running') continue;
        job.delivered = true;
        jobs.delete(job.id);
        reaped.set(String(job.pid), job.exitCode);
      }
      return { stdout: listing, stderr: '', exitCode: 0 };
    },
    kill: (scope, operands) => {
      if (operands.some((operand) => operand === '-l' || operand === '-L')) return { stdout: SIGNAL_LISTING, stderr: '', exitCode: 0 };
      let signal = 15;
      const ids = [];
      for (let at = 0; at < operands.length; at++) {
        const operand = operands[at];
        const spec = operand === '-s' || operand === '-n' ? operands[++at] : operand.startsWith('-') && ids.length === 0 && operand !== '--' ? operand.slice(1) : null;
        if (spec === null) {
          if (operand !== '--') ids.push(operand);
          continue;
        }
        const number = signalNumber(spec);
        if (number === null) return { stdout: '', stderr: `bash: kill: ${spec}: invalid signal specification\n`, exitCode: 1 };
        signal = number;
      }
      if (ids.length === 0) return { stdout: '', stderr: 'kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n', exitCode: 2 };
      let stderr = '';
      for (const operand of ids) {
        const port = /^:(\d+)$/.exec(operand)?.[1];
        if (port) {
          if (!engine.stop(Number(port))) stderr += `bash: kill: (${operand}) - nothing listens on port ${port}\n`;
          continue;
        }
        const job = findJob(operand, scope);
        if (!job) {
          stderr += /^%/.test(operand) ? `bash: kill: ${operand}: no such job\n` : /^\d+$/.test(operand) ? `bash: kill: (${operand}) - No such process\n` : `bash: kill: ${operand}: arguments must be process or job IDs\n`;
        } else if (signal !== 0 && job.state === 'running') {
          job.signal = signal;
          job.kill();
        }
      }
      return { stdout: '', stderr, exitCode: stderr === '' ? 0 : 1 };
    },
    wait: async (scope, operands) => {
      const next = operands.some((operand) => /^-[fn]*n[fn]*$/.test(operand));
      const named = operands.filter((operand) => !/^-[fn]+$/.test(operand) && operand !== '--');
      let stderr = '';
      const targets = [];
      for (const operand of named) {
        const job = findJob(operand, scope);
        if (job) targets.push({ job });
        else if (reaped.has(operand)) targets.push({ job: null, exitCode: reaped.get(operand) });
        else if (operand !== '0') {
          stderr += /^%/.test(operand) ? `bash: wait: ${operand}: no such job\n` : /^\d+$/.test(operand) ? `bash: wait: pid ${operand} is not a child of this shell\n` : `bash: wait: \`${operand}': not a pid or valid job spec\n`;
          targets.push({ job: null, exitCode: 127 });
        }
      }
      const pending = named.length ? targets.filter((target) => target.job) : [...jobs.values()].filter((job) => job.scope === scope && !job.delivered).map((job) => ({ job }));
      if (next && pending.length === 0) return { stdout: '', stderr, exitCode: 127 };
      const chosen = next ? [await Promise.race(pending.map((target) => target.job.done.then(() => target)))] : pending;
      await Promise.all(chosen.map((target) => target.job.done));
      const stdout = chosen.map((target) => deliver(target.job)).join('');
      for (const { job } of chosen) {
        if (!jobs.has(job.id)) continue;
        jobs.delete(job.id);
        reaped.set(String(job.pid), job.exitCode);
      }
      const statuses = next ? [chosen[0].job.exitCode] : named.length ? targets.map((target) => (target.job ? target.job.exitCode : target.exitCode)) : [0];
      status = statuses.at(-1) ?? 0;
      return { stdout, stderr, exitCode: status };
    },
  };

  const jobControl = (name, scope, operands) => (name === 'wait' ? jobBuiltins.wait(scope, operands) : name === 'jobs' ? jobBuiltins.jobs(scope, operands) : jobBuiltins.kill(scope, operands));

  const changeDir = (arg) => {
    const next = posix.resolve(engine.cwd(), arg);
    const info = statSync(next, { throwIfNoEntry: false });
    if (!info) throw new Error(`cd: ${arg}: No such file or directory`);
    if (!info.isDirectory()) throw new Error(`cd: ${arg}: Not a directory`);
    engine.setCwd(next);
  };

  const runText = async (text, record) => {
    const words = text.trim().split(/\s+/);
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
    return await runForeground(text, record);
  };

  const runStep = async (command, record, { whole = false } = {}) => {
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
    const result = await runText(text, record);
    const interrupted = record.abort.signal.aborted && result.ok !== false;
    const outcome = interrupted ? { ...result, ok: false, exitCode: 130, output: `${result.output ?? ''}cancelled\n` } : result;
    const late = drainJobs();
    return late === '' ? outcome : { ...outcome, output: (outcome.output ?? '') + late };
  };

  const withStopNote = async (result, stops) => {
    const outcomes = await Promise.all(stops.map((stop) => stop.settle()));
    const unconfirmed = outcomes.flatMap((outcome) => outcome.running);
    const note = stopNote({ children: stops.reduce((sum, stop) => sum + stop.children, 0), settled: unconfirmed.length === 0, running: unconfirmed }, 'call');
    const output = result.output ?? '';
    return { ...result, output: `${output}${output === '' || output.endsWith('\n') ? '' : '\n'}${note}` };
  };

  const inCall = async (work, key) => {
    call += 1;
    const record = { key, number: call, abort: new AbortController(), stops: [], notices: [] };
    latest = record;
    live.add(record);
    try {
      const result = await work(record);
      return record.abort.signal.aborted ? await withStopNote(result, record.stops) : result;
    } finally {
      live.delete(record);
    }
  };

  const halt = (record) => {
    record.abort.abort();
    for (const job of jobs.values()) {
      if (job.call !== record.number || job.state !== 'running') continue;
      job.delivered = true;
      const sent = job.kill();
      if (sent.killed) record.stops.push({ children: sent.children, settle: async () => ({ running: (await job.settle()).unconfirmed }) });
      job.done.then(() => jobs.delete(job.id));
    }
  };

  return {
    async run(command, options = {}) {
      return inCall(async (record) => {
        const lines = command.endsWith('\n') ? command.slice(0, -1).split('\n') : command.split('\n');
        if (lines.length === 1) return runStep(command, record, options);
        let whole = engine.statements(command) !== null;
        if (!whole) {
          try {
            parseScript(command, 1);
            whole = true;
          } catch {
            whole = false;
          }
        }
        if (whole) return runStep(command, record, { ...options, whole: true });
        let output = '';
        let last = { ...empty };
        for (const line of lines) {
          if (record.abort.signal.aborted) break;
          last = await runStep(line, record, options);
          output += last.output ?? '';
        }
        return { ...last, output };
      }, options.key).finally(() => {
        if (terminal) return;
        heredocs.reset();
        quotePending = null;
      });
    },
    runOne: (command, options = {}) => inCall((record) => runStep(command, record, options), options.key),
    async loadRc() {
      const { script, errors } = rcScript((text) => engine.statements(text));
      if (!script) return { ...empty, output: errors };
      const result = await inCall((record) => runStep(script, record, { whole: true }));
      status = 0;
      return { ...result, output: errors + result.output };
    },
    jobList: () => [...jobs.values()].filter((job) => job.state === 'running').map((job) => ({
      id: job.id,
      pid: job.pid,
      command: job.command,
      stop: () => {
        job.signal = 15;
        job.kill();
      },
    })),
    onJobs(listener) {
      jobListeners.add(listener);
      return () => jobListeners.delete(listener);
    },
    async cancel(key) {
      heredocs.reset();
      quotePending = null;
      for (const record of live) if (key === undefined || record.key === key) halt(record);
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

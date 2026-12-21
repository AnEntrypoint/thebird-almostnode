import { BUILTIN_NAMES, runBuiltin } from './builtins.js';
import { killallCommand, npmScriptOf, pgrepCommand, pkillCommand, psCommand } from './shell-ps.js';
import { createEngine } from './node-engine.js';
import { SETTLE_MS, createRun } from './shell-wrap.js';
import { needsExpansion, splitSegments } from './shell-split.js';
import { createHeredocCollector } from './shell-heredoc.js';
import { JOB_PID_VARIABLE, TOP_SCOPE } from './shell-jobs.js';
import { SIGNAL_LISTING, signalLabel, signalNumber, signalTitle } from './shell-trap.js';
import { parseScript, tokenize } from './shell-parse.js';
import { readFileSync, statSync, writeFileSync } from './shims/fs.js';
import { forgetCommandLines, hasProcess, liveEnv, liveTargets, nextPid, registerProcess, signalProcess } from './shell-live.js';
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
  let stops = [];
  let columns = 80;
  let rows = 24;
  const jobs = new Map();
  const reaped = new Map();
  let notices = [];
  let engine = null;

  const pageRunners = Object.fromEntries(BUILTIN_NAMES.filter((name) => !ENGINE_COMMANDS.has(name)).map((name) => [
    name,
    (argv, context) => runBuiltin(name, argv, { cwd: context.cwd, signal: context.signal ?? abort.signal, timeoutMs: commandTimeoutMs, stdin: context.stdin, exec: context.exec, env: context.env, merged: context.merged }),
  ]));
  engine = createEngine({ cwd, builtins: pageRunners, extraNames: BUILTIN_NAMES, env: { COLUMNS: String(columns), LINES: String(rows) }, jobs: { start: (spec) => startJob(spec), control: (name, scope, operands) => jobControl(name, scope, operands) } });
  await engine.ready();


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
    notices = [];
    const result = await runLine(engine, command, status, abort, run);
    if (run.aborted) stops.push({ children: run.cancelled, settle: async () => run.settle() });
    status = result.exitCode;
    return { ok: result.exitCode === 0, exitCode: result.exitCode, signal: null, output: notices.join('') + result.output };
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
    const finished = executor.ready().then(() => runLine(executor, line, 0, own, run));
    const done = finished.then(async (result) => {
      job.finished = true;
      if (!job.killed) return result;
      if (job.quiet) return { ...result, output: result.output.replace(/(^|\n)cancelled\n$/, '$1') };
      const outcome = await run.settle();
      return { ...result, output: result.output + stopNote({ children: job.children, ...outcome }) };
    }, (error) => {
      job.finished = true;
      throw error;
    });
    return {
      done,
      run,
      kill: (quiet = false) => {
        if (job.finished || job.killed) return { killed: false, children: job.children };
        job.killed = true;
        job.quiet = quiet;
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
    if (abort.signal.aborted || parent?.aborted) return null;
    jobCount += 1;
    const id = jobCount;
    const numbers = [...jobs.values()].filter((other) => other.scope === scope).map((other) => other.number);
    const number = numbers.length ? Math.max(...numbers) + 1 : 1;
    const job = { id, number, pid: nextPid(), scope, command: text, cwd: where ?? engine.cwd(), call, state: 'running', exitCode: null, output: '', signal: null, children: [] };
    jobs.set(id, job);
    if (scope === TOP_SCOPE) notices.push(`[${number}] started\n`);
    const spawned = spawnLine([...definitions, text].join('\n'), { cwd: where, env: { ...env, ...liveEnvFor(text, job.cwd, env), [JOB_PID_VARIABLE]: String(job.pid) } });
    job.run = spawned.run;
    job.settle = spawned.settle;
    job.kill = (quiet = false) => {
      for (const child of job.children) {
        child.delivered = true;
        child.kill(quiet);
      }
      return spawned.kill(quiet);
    };
    const unregister = registerProcess(job.pid, {
      kill: (name) => {
        if (job.state !== 'running') return false;
        job.signal = signalNumber(name);
        job.kill(true);
        return 'terminated';
      },
    }, { fallback: true });
    [...jobs.values()].find((owner) => owner.run === parent)?.children.push(job);
    if (scope !== TOP_SCOPE) {
      parent?.stopped?.then(() => {
        job.delivered = true;
        job.kill();
      });
    }
    job.done = spawned.done.then(async (result) => {
      unregister();
      forgetCommandLines(job.pid);
      await Promise.all(job.children.map((child) => child.done));
      job.state = 'done';
      job.exitCode = job.signal === null ? result.exitCode : 128 + job.signal;
      job.reaped = result.exitCode === 124;
      job.output = job.reaped ? '' : result.output + job.children.filter((child) => !child.delivered).map(deliver).join('');
    }, (error) => {
      forgetCommandLines(job.pid);
      job.state = 'done';
      job.exitCode = 1;
      job.output = String(error?.message ?? error);
    });
    return job;
  };

  const deliver = (job) => {
    const out = job.delivered ? '' : job.reaped ? `[${job.number}] reaped at its deadline\t${job.command}\n` : job.output;
    job.delivered = true;
    if (job.state === 'done' && job.scope !== TOP_SCOPE) {
      jobs.delete(job.id);
      reaped.set(String(job.pid), job.exitCode);
    }
    return out;
  };

  const drainJobs = () => {
    const finished = [...jobs.values()].filter((job) => job.state !== 'running');
    const output = finished.filter((job) => !job.delivered).map(deliver).join('');
    for (const job of finished) {
      jobs.delete(job.id);
      reaped.set(String(job.pid), job.exitCode);
    }
    return output;
  };

  const findJob = (operand, scope) => {
    const current = /^%[%+-]?$/.exec(operand);
    if (current) return [...jobs.values()].filter((job) => job.scope === scope).at(operand === '%-' ? -2 : -1);
    const byJob = /^%(\d+)$/.exec(operand);
    if (byJob) return [...jobs.values()].find((job) => job.scope === scope && job.number === Number(byJob[1]));
    return /^\d+$/.test(operand) ? [...jobs.values()].find((entry) => entry.pid === Number(operand)) : undefined;
  };

  const jobState = (job) => (job.state === 'running' ? 'Running' : job.signal !== null ? signalLabel(job.signal) : job.exitCode === 0 ? 'Done' : `Exit ${job.exitCode}`);

  const jobBuiltins = {
    jobs: (scope, operands = []) => {
      const pidsOnly = operands.some((operand) => /^-\w*p/.test(operand));
      const withPids = operands.some((operand) => /^-\w*l/.test(operand));
      const listed = [...jobs.values()].filter((job) => job.scope === scope);
      const marks = new Map([[listed.at(-1)?.id, '+'], [listed.at(-2)?.id, '-']]);
      const listing = listed.map((job) => (pidsOnly ? `${job.pid}\n` : `[${job.number}]${marks.get(job.id) ?? ' '} ${withPids ? `${job.pid} ` : ' '}${jobState(job).padEnd(24)}${job.command}${job.state === 'running' ? ' &' : ''}\n`)).join('');
      let earlier = '';
      for (const job of listed) {
        if (job.state === 'running') continue;
        earlier += deliver(job);
        jobs.delete(job.id);
        reaped.set(String(job.pid), job.exitCode);
      }
      return { stdout: earlier + listing, stderr: '', exitCode: 0 };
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
        const job = findJob(operand, scope);
        if (job) signalJob({ job }, signal);
        else if (/^\d+$/.test(operand) && hasProcess(operand)) {
          if (signal !== 0) signalProcess(operand, signalTitle(signal));
        } else {
          stderr += /^%/.test(operand) ? `bash: kill: ${operand}: no such job\n` : /^\d+$/.test(operand) ? `bash: kill: (${operand}) - No such process\n` : `bash: kill: ${operand}: arguments must be process or job IDs\n`;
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

  const liveEnvFor = (text, at, env) => {
    const targets = liveTargets(text, at, env ?? {});
    if (!targets) return {};
    try {
      for (const target of [targets.stdout, targets.stderr]) if (target && !target.append) writeFileSync(target.path, '');
    } catch {
      return {};
    }
    return liveEnv(targets);
  };

  const readPackage = (at) => {
    try {
      return JSON.parse(readFileSync(posix.join(at, 'package.json'), 'utf8'));
    } catch {
      return null;
    }
  };

  const processRows = () => {
    const running = [...jobs.values()].filter((job) => job.state === 'running');
    return running.map((job) => ({ job, pid: job.pid, ppid: running.find((owner) => owner.children.includes(job))?.pid ?? 1, command: job.command, runs: npmScriptOf(job.command, () => readPackage(job.cwd)) }));
  };

  function signalJob({ job }, signal) {
    if (signal === 0 || job.state !== 'running') return;
    if (signalProcess(job.pid, signalTitle(signal)) === 'handled') return;
    if (job.state !== 'running') return;
    job.signal = signal;
    job.kill(true);
  }

  const processCommands = {
    ps: (operands) => psCommand(operands, processRows()),
    pgrep: (operands) => pgrepCommand(operands, processRows()),
    pkill: (operands) => pkillCommand(operands, processRows(), signalJob),
    killall: (operands) => killallCommand(operands, processRows(), signalJob),
  };

  const jobControl = (name, scope, operands) => (Object.hasOwn(processCommands, name) ? processCommands[name](operands) : name === 'wait' ? jobBuiltins.wait(scope, operands) : name === 'jobs' ? jobBuiltins.jobs(scope, operands) : jobBuiltins.kill(scope, operands));

  const changeDir = (arg) => {
    const next = posix.resolve(engine.cwd(), arg);
    const info = statSync(next, { throwIfNoEntry: false });
    if (!info) throw new Error(`cd: ${arg}: No such file or directory`);
    if (!info.isDirectory()) throw new Error(`cd: ${arg}: Not a directory`);
    engine.setCwd(next);
  };

  const runText = async (text) => {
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
    const early = drainJobs();
    const ran = await runText(text);
    const result = early === '' ? ran : { ...ran, output: early + (ran.output ?? '') };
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

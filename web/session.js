import * as fsShim from './shims/fs.js';
import { BufferOut, CancelSignal, ExitSignal, Input, LoopSignal, ReturnSignal } from './coreutils/io.js';
import { BUILTINS } from './coreutils/shbuiltins.js';
import { coreutils } from './coreutils/index.js';
import { Shell } from './sh-interp.js';

const registry = new Map();
for (const [name, fn] of Object.entries(coreutils)) registry.set(name, { fn, page: false });

export const registerCommand = (name, fn) => {
  registry.set(name, { fn, page: true });
};

export const unregisterCommand = (name) => registry.delete(name);

const host = {
  fs: fsShim,
  commands: {
    get: (name) => registry.get(name),
    names: () => [...registry.keys()],
  },
};

const HIDDEN = new Set(['__tbps']);

export const createSession = ({ cwd = '/workspace', env = {} } = {}) => {
  fsShim.mkdirSync('/tmp', { recursive: true });
  const shell = Shell.create(host, { cwd, env });
  let queue = Promise.resolve();
  let active = null;

  const collectJobs = (out, err) => {
    for (const job of shell.shared.jobs.values()) {
      if (!job.done || job.flushed) continue;
      job.flushed = true;
      out.write(job.out.text());
      err.write(job.err.text());
    }
  };

  const execute = async (command, dir, status, options) => {
    if (dir && shell.cwd !== dir) {
      shell.cwd = dir;
      shell.setScalar('PWD', dir);
    }
    if (status !== undefined && status !== null && status !== '') shell.status = Number(status);
    const controller = new AbortController();
    const outer = options.signal;
    const onAbort = () => controller.abort();
    if (outer) {
      if (outer.aborted) controller.abort();
      else outer.addEventListener('abort', onAbort);
    }
    active = controller;
    shell.shared.signal = controller.signal;
    shell.shared.lastYield = Date.now();
    const out = new BufferOut();
    const err = new BufferOut();
    const io = { 0: new Input(options.stdin ?? ''), 1: out, 2: err };
    let exitCode;
    try {
      exitCode = await shell.runSource(command, io);
    } catch (error) {
      if (error instanceof ExitSignal || error instanceof ReturnSignal) exitCode = error.code;
      else if (error instanceof LoopSignal) exitCode = 0;
      else if (error instanceof CancelSignal || controller.signal.aborted) {
        err.write('cancelled\n');
        exitCode = 130;
      } else {
        err.write(`bash: ${error?.message ?? error}\n`);
        exitCode = 1;
      }
    }
    try {
      await shell.runTrapExit(io);
    } catch (error) {
      if (!(error instanceof ExitSignal || error instanceof CancelSignal)) err.write(`bash: ${error?.message ?? error}\n`);
    }
    for (const sink of shell.shared.sinks.splice(0)) sink.close?.();
    for (const path of shell.shared.temps.splice(0)) {
      try {
        fsShim.rmSync(path, { force: true });
      } catch {
        continue;
      }
    }
    collectJobs(out, err);
    outer?.removeEventListener('abort', onAbort);
    active = null;
    shell.status = exitCode;
    return { exitCode, stdout: out.text(), stderr: err.text(), cwd: shell.cwd };
  };

  return {
    shell,
    run(command, dir, status, options = {}) {
      const next = queue.then(() => execute(command, dir, status, options));
      queue = next.catch(() => {});
      return next;
    },
    cancel() {
      active?.abort();
    },
    commands() {
      const names = new Set([...Object.keys(BUILTINS), ...registry.keys(), ...shell.funcs.keys(), ...shell.aliases.keys()]);
      for (const hidden of HIDDEN) names.delete(hidden);
      return [...names].sort();
    },
  };
};

let defaultSession = null;

const ensure = () => {
  defaultSession ??= createSession();
  return defaultSession;
};

export const runSessionLine = (command, cwd, status, options = {}) => ensure().run(command, cwd, status, options);

export const cancelSession = () => ensure().cancel();

export const sessionCommands = () => ensure().commands();

export const resetSession = () => {
  defaultSession = null;
};

let stagedCommands = 0;

export const stageCommand = (text) => {
  const dir = '/workspace/.thebird/session';
  fsShim.mkdirSync(dir, { recursive: true });
  const path = dir + '/cmd-' + stagedCommands++ + '.sh';
  fsShim.writeFileSync(path, text + '\n');
  return path;
};

import { Bash, defineCommand } from './vendor/engine-deps/deps.js';
import { getServer, getAllServers, setServerCloseCallback, setServerListenCallback } from './engine/index.js';
import { WorkspaceAdapter, WorkspaceFS } from './node-fs.js';
import { realpathSync } from './shims/fs.js';
import { runNode } from './node-run.js';
import { runDate } from './shell-date.js';
import { runNpm, runNpx } from './node-npm.js';
import { notifyLocalServers, registerLocalServers } from './local-servers.js';
import { PATH_COMMAND, pathCommand, scriptPaths, untraced } from './shell-scripts.js';
import { trapCommand } from './shell-trap.js';
import { sessionOf, variablesOf } from './shell-state.js';
import { recorded } from './shell-history.js';
import { SHELL_PID, SHELL_PPID, interruptible, openShell } from './shell-process.js';
import { cmpCommand } from './shell-cmp.js';
import { patchCommand } from './shell-patch.js';
import { xxdCommand } from './shell-xxd.js';
import { odFront } from './shell-od.js';
import { ddCommand } from './shell-dd.js';
import { bcCommand } from './shell-bc.js';
import { readlinkCommand, realpathCommand } from './shell-realpath.js';
import { statCommand } from './shell-stat.js';
import { referenceDate, touchCommand } from './shell-times.js';
import { nohupCommand } from './shell-nohup.js';
import { UMASK_VARIABLE, umaskCommand, umaskScope } from './shell-umask.js';
import { ulimitCommand, unlinkCommand } from './shell-limits.js';
import { BACKGROUND_COMMAND, JOB_COMMANDS, JOB_PID_VARIABLE, LAST_PID, jobControl, noJobs } from './shell-jobs.js';
import { PROCESS_COMMANDS, commandLines } from './shell-ps.js';
import { wholeText } from './byte-text.js';
import { PARENT_PID, PROCESS_GROUP, claimChannel, liveWriter, nextPid, processControl, reportSignal, sinkOf } from './shell-live.js';
import { borrowedInput, lateInput } from './process-input.js';
import { tailFollow } from './shell-tail.js';
import { MERGED_VARIABLE, mergedRecorder } from './shell-order.js';
import { nulFront } from './shell-nul.js';
import { COMPRESSED_READERS } from './shell-gzip.js';
import { UTILITIES } from './shell-utilities.js';
import { BOUNDED_VARIABLE, remainingTime, timeoutFront } from './shell-timeout.js';
import { gnuMessages } from './shell-errors.js';
import { abortGate, commandSignal, createRun, envExports, gateVfs, sanitizedAccounting, shellOptions, sleepCommand, versionProbe, wrapCommands, writeGate } from './shell-wrap.js';
import { sharedInput, streamPaths } from './shell-stdin.js';

const BASE_PATH = '/usr/local/bin:/usr/bin:/bin:/workspace/node_modules/.bin';
const LIMITS = { maxCommandCount: 200000, maxLoopIterations: 5000000, maxCallDepth: 400 };
const JOB_LIMITS = { ...LIMITS, maxExecutionTimeMs: 2 ** 31 - 1 };
const STATE_COMMAND = '__thebird_state';
const STATUS_COMMAND = '__thebird_status';
const LIST_COMMAND = '__thebird_commands';
const WITHIN_COMMAND = '__thebird_within';
const ENDS_SHELL = new Set(['ExitError', 'ErrexitError']);

const realFolder = (cwd) => {
  try {
    return realpathSync(cwd);
  } catch {
    return cwd;
  }
};
const envObject = (ctx) => Object.fromEntries(ctx.env);
const chunkTargets = (...targets) => {
  const live = targets.filter(Boolean);
  return live.length === 0 ? undefined : (stream, text) => live.forEach((target) => target(stream, text));
};
const programEnv = (ctx) => Object.fromEntries((ctx.exportedEnv ? Object.entries(ctx.exportedEnv) : [...ctx.env]).filter(([name]) => !name.startsWith('__thebird_')));
const INHERITED = [UMASK_VARIABLE, BOUNDED_VARIABLE, PROCESS_GROUP, SHELL_PID];
const childShell = (ctx) => (line, { env = programEnv(ctx), detached = false, bounded = false, ...options } = {}) => {
  const kept = INHERITED.filter((name) => ctx.env.has(name) && !(detached && name === PROCESS_GROUP)).map((name) => [name, ctx.env.get(name)]);
  return ctx.exec(line, { ...options, newShell: true, env: { ...Object.fromEntries(kept), ...(bounded ? { [BOUNDED_VARIABLE]: '1' } : {}), ...env } });
};

const qjsSource = (code) => `try { const result = eval(${JSON.stringify(code)}); if (result !== undefined) console.log(String(result)); } catch (error) { console.error(String(error.name) + ': ' + String(error.message)); process.exit(1); }`;

export const createEngine = ({ cwd = '/workspace', builtins = {}, extraNames = [], vfs = new WorkspaceFS(), env = {}, kept, jobs = noJobs, interactive = true, lasting = false } = {}) => {
  const state = { cwd, env: { ...env }, kept, status: 0, bin: null };
  const servers = new Set();
  const works = new Map();
  const shellPid = Number(env[SHELL_PID]) || nextPid();
  state.env[SHELL_PID] = String(shellPid);

  setServerListenCallback((port) => {
    servers.add(port);
    notifyLocalServers();
  });
  setServerCloseCallback((port) => {
    servers.delete(port);
    notifyLocalServers();
  });

  const result = (value) => ({ stdout: value.stdout ?? '', stderr: value.stderr ?? '', exitCode: value.exitCode ?? 0, ...(value.stdoutKind ? { stdoutKind: value.stdoutKind } : {}), ...(value.internalStdinConsumed === undefined ? {} : { internalStdinConsumed: value.internalStdinConsumed }) });
  const builtinCommand = (name, run) => defineCommand(name, async (args, ctx) => {
    try {
      const output = await builtins[name](args, { cwd: realFolder(ctx.cwd), stdin: () => ctx.stdin ?? '', env: programEnv(ctx), signal: commandSignal(run, ctx), exec: childShell(ctx), merged: ctx.env.get(MERGED_VARIABLE) === '1' });
      if (typeof output?.exitCode === 'number') return result(output);
      return result({ stdout: String(output ?? '') && !String(output).endsWith('\n') ? `${output}\n` : String(output ?? '') });
    } catch (error) {
      if (error?.stdout !== undefined) return result({ stdout: error.stdout, stderr: error.stderr, exitCode: error?.exitCode ?? 1 });
      const message = String(error?.message ?? error);
      const own = name === 'sqlite3' || message.startsWith(`${name}:`) || message.startsWith(`${name} `);
      return result({ stderr: `${own ? '' : `${name}: `}${message}\n`, exitCode: error?.exitCode ?? 1 });
    }
  });

  const commandsFor = (run) => {
    const scoped = gateVfs(vfs, run, () => self.commands());
    const appendLive = (path, text) => scoped.appendFileSync(path, text);
    const nodeOptions = (ctx, merged, live = liveWriter(appendLive, ctx)) => {
      const pid = Number(ctx.env.get(JOB_PID_VARIABLE)) || nextPid();
      return { vfs: scoped, cwd: realFolder(ctx.cwd), env: programEnv(ctx), stdin: borrowedInput(ctx) ?? (() => ctx.stdin), signal: commandSignal(run, ctx), keepAlive: interactive && ctx.env.get(BOUNDED_VARIABLE) !== '1' ? null : (program) => program.serving(), exec: childShell(ctx), channel: claimChannel(ctx), remaining: () => remainingTime(ctx), died: reportSignal(ctx), onChunk: chunkTargets(live?.onChunk, sinkOf(ctx), merged?.onChunk), control: processControl(ctx, pid), pid, ppid: Number(ctx.env.get(PARENT_PID) ?? ctx.env.get(SHELL_PID)) || 1 };
    };
    const settled = (live, outcome) => result(live?.settle(outcome) ?? outcome);
    const ordered = async (ctx, live, start) => {
      const merged = ctx.env.get(MERGED_VARIABLE) === '1' && !live ? mergedRecorder() : null;
      const outcome = await start(merged);
      return merged ? merged.settle(outcome) : outcome;
    };
    return [
      defineCommand('sleep', sleepCommand(run)),
      defineCommand('node', async (args, ctx) => {
        const live = liveWriter(appendLive, ctx);
        return settled(live, await ordered(ctx, live, (merged) => runNode({ ...nodeOptions(ctx, merged, live), argv: args })));
      }),
      defineCommand('qjs', async (args, ctx) => {
        if (args.length !== 2 || args[0] !== '-e') return result({ stderr: 'usage: qjs -e <code>\n', exitCode: 1 });
        return result(await runNode({ ...nodeOptions(ctx), argv: ['-e', qjsSource(args[1])] }));
      }),
      defineCommand('npm', async (args, ctx) => result(await runNpm({ vfs: scoped, argv: args, cwd: realFolder(ctx.cwd), context: ctx }))),
      defineCommand('npx', async (args, ctx) => result(await runNpx({ vfs: scoped, argv: args, cwd: realFolder(ctx.cwd), context: ctx, signal: commandSignal(run, ctx) }))),
      defineCommand('date', async (args, ctx) => {
        const dated = await referenceDate(args, ctx);
        return result(dated.error ?? (await runDate(dated.args, envObject(ctx))));
      }),
      defineCommand('touch', async (args, ctx) => result(await touchCommand(args, ctx))),
      defineCommand('cmp', async (args, ctx) => result(await cmpCommand(args, ctx))),
      defineCommand('patch', async (args, ctx) => result(await patchCommand(args, ctx))),
      ...Object.entries(UTILITIES).map(([name, run]) => defineCommand(name, async (args, ctx) => result(await run(args, ctx)))),
      defineCommand('xxd', async (args, ctx) => result(await xxdCommand(args, ctx))),
      defineCommand('dd', async (args, ctx) => result(await ddCommand(args, ctx))),
      defineCommand('bc', async (args, ctx) => result(await bcCommand(args, ctx))),
      defineCommand('realpath', async (args, ctx) => result(await realpathCommand(args, ctx))),
      defineCommand('readlink', async (args, ctx) => result(await readlinkCommand(args, ctx))),
      defineCommand('stat', async (args, ctx) => result(await statCommand(args, ctx))),
      defineCommand('nohup', async (args, ctx) => result(await nohupCommand(args, ctx))),
      defineCommand('umask', async (args, ctx) => result(await umaskCommand(args, ctx))),
      defineCommand('ulimit', async (args, ctx) => result(await ulimitCommand(args, ctx))),
      defineCommand('unlink', async (args, ctx) => result(await unlinkCommand(args, ctx))),
      ...Object.entries(JOB_COMMANDS).map(([name, internal]) => defineCommand(internal, async (args, ctx) => {
        const work = jobs.control(name, ctx.jobScope, args);
        return result(await (name === 'wait' ? interruptible(ctx.env.get(JOB_PID_VARIABLE) ?? ctx.env.get(SHELL_PID), work) : work));
      })),
      ...PROCESS_COMMANDS.map((name) => defineCommand(name, async (args) => result(await jobs.control(name, null, args)))),
      defineCommand(BACKGROUND_COMMAND, async ([text], ctx) => {
        const inherited = ctx.shellState();
        const started = jobs.start({ scope: ctx.jobScope, text, cwd: ctx.cwd, env: envObject(ctx), kept: inherited, parent: run });
        if (started === null) return result(await ctx.exec(text, { cwd: ctx.cwd, env: envObject(ctx), shell: { kept: inherited } }));
        ctx.env.set(LAST_PID, String(started.pid));
        return result({});
      }),
      defineCommand(STATE_COMMAND, async (args, ctx) => {
        keep(ctx.cwd, ctx.shellState());
        return result({ exitCode: Number(args[0]) || 0 });
      }),
      defineCommand(WITHIN_COMMAND, async ([key], ctx) => {
        await works.get(key)({ exec: childShell(ctx), vfs: scoped });
        return result({});
      }),
      defineCommand(STATUS_COMMAND, async (args) => result({ exitCode: Number(args[0]) || 0 })),
      defineCommand('which', async (args, ctx) => {
        const registered = new Set(ctx.getRegisteredCommands?.() ?? []);
        const found = args.filter((arg) => !arg.startsWith('-')).map((name) => (registered.has(name) ? `/usr/bin/${name}` : null));
        const missing = found.some((entry) => entry === null);
        return result({ stdout: found.filter(Boolean).map((entry) => `${entry}\n`).join(''), exitCode: missing || found.length === 0 ? 1 : 0 });
      }),
      defineCommand(LIST_COMMAND, async (args, ctx) => result({ stdout: `${(ctx.getRegisteredCommands?.() ?? []).join('\n')}\n` })),
      ...Object.keys(builtins).map((name) => builtinCommand(name, run)),
    ];
  };

  const build = (run) => {
    const bash = new Bash({
      fs: writeGate(new WorkspaceAdapter(vfs, () => self.commands(), [STATE_COMMAND, STATUS_COMMAND, LIST_COMMAND, WITHIN_COMMAND, PATH_COMMAND, BACKGROUND_COMMAND, ...Object.values(JOB_COMMANDS)]), run),
      cwd,
      env: { HOME: '/workspace', USER: 'user', PATH: BASE_PATH, SHELL: '/bin/bash', NODE_ENV: 'development', TERM: 'xterm-256color', [UMASK_VARIABLE]: '0022' },
      customCommands: commandsFor(run),
      executionLimits: interactive ? LIMITS : JOB_LIMITS,
    });
    wrapCommands(bash, [commandLines, sanitizedAccounting, shellOptions((script, options) => bash.exec(script, options)), envExports, gnuMessages, odFront, nulFront, timeoutFront, versionProbe(), umaskScope, tailFollow(run), sharedInput, streamPaths, lateInput, abortGate(run)]);
    const exec = bash.exec.bind(bash);
    bash.exec = (script, options) => exec(script, { rawScript: true, ...options });
    for (const [name, read] of Object.entries(COMPRESSED_READERS)) bash.registerCommand(defineCommand(name, async (args, ctx) => result(await read(bash.commands, args, ctx))));
    bash.registerCommand(defineCommand(PATH_COMMAND, pathCommand(bash.commands)));
    bash.registerCommand(defineCommand('trap', trapCommand));
    bash.registerTransformPlugin(scriptPaths);
    bash.registerTransformPlugin(jobControl(interactive, bash.commands));
    return bash;
  };

  const keep = (dir, shellState) => {
    state.cwd = dir;
    state.kept = (lasting ? sessionOf : variablesOf)(shellState);
    state.env = Object.fromEntries(state.kept.env);
  };

  let names = [];
  let recording = false;
  let self = null;
  let parser = null;
  const loadNames = async () => {
    const listed = await build(createRun(undefined)).exec(LIST_COMMAND);
    names = listed.stdout.split('\n').filter((name) => name && !name.startsWith('__thebird_'));
  };

  const searchPath = () => {
    const bin = `${state.cwd}/node_modules/.bin`;
    const entries = state.env.PATH ? state.env.PATH.split(':') : null;
    const at = entries?.indexOf(state.bin) ?? -1;
    state.bin = bin;
    return entries ? entries.with(at === -1 ? 0 : at, at === -1 ? entries[0] : bin).join(':') : `${bin}:${BASE_PATH}`;
  };

  self = {
    vfs,
    async ready() {
      await loadNames();
      if (!lasting) return;
      await self.exec('shopt -s expand_aliases');
      recording = true;
    },
    async exec(line, { signal, env = {}, status = state.status, run = createRun(signal) } = {}) {
      if (recording) state.env = recorded(state.env, line);
      const prefix = status === 0 ? '' : `${STATUS_COMMAND} ${status}; `;
      let response;
      const opened = openShell({ pid: shellPid, ppid: Number(state.env[SHELL_PPID]) || 1, bashPid: Number(state.env[JOB_PID_VARIABLE]) || shellPid, ends: false });
      opened.shell.kept = state.kept;
      try {
        response = await Promise.race([build(run).exec(`${prefix}${line}\n${STATE_COMMAND} $?`, {
          cwd: state.cwd,
          env: { ...state.env, ...env, PATH: searchPath() },
          signal: run.signal,
          shell: opened.shell,
        }), run.hardStop]);
      } finally {
        opened.close();
        run.release();
      }
      const { stopped } = opened.shell;
      if (lasting && stopped && !ENDS_SHELL.has(stopped.by)) keep(stopped.cwd, stopped.kept);
      return { exitCode: response.exitCode, stdout: wholeText(untraced(response.stdout)).toWellFormed(), stderr: wholeText(untraced(response.stderr)).toWellFormed(), cwd: state.cwd };
    },
    async within(work, env = {}) {
      const key = String(works.size + 1);
      let done;
      const running = new Promise((resolve, reject) => {
        done = { resolve, reject };
      });
      works.set(key, (shell) => work(shell).then(done.resolve, done.reject));
      try {
        await build(createRun(new AbortController().signal)).exec(`${WITHIN_COMMAND} ${key}`, { cwd, env });
      } finally {
        works.delete(key);
      }
      return running;
    },
    unfinished(text) {
      parser ??= new Bash();
      return parser.unfinished(text);
    },
    cwd: () => state.cwd,
    fork: (at = {}) => createEngine({ cwd: at.cwd ?? state.cwd, builtins, extraNames, vfs, env: at.env ?? state.env, kept: at.kept ?? (at.env ? undefined : state.kept), jobs, interactive: false }),
    setCwd(next) {
      state.cwd = next;
    },
    setEnv(next) {
      Object.assign(state.env, next);
    },
    commands: () => [...new Set([...names, ...extraNames])].sort(),
    servers: () => [...getAllServers().keys()],
    stop(port) {
      const server = getServer(port);
      if (!server) return false;
      server._stop();
      return true;
    },
  };
  registerLocalServers(self);
  return self;
};

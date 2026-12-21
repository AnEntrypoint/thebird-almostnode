import { Bash, defineCommand } from './vendor/engine-deps/deps.js';
import { getServer, getAllServers, setServerCloseCallback, setServerListenCallback } from './engine/index.js';
import { WorkspaceAdapter, WorkspaceFS } from './node-fs.js';
import { runNode } from './node-run.js';
import { runDate } from './shell-date.js';
import { runNpm, runNpx } from './node-npm.js';
import { posix } from 'gm-lib';
import { notifyLocalServers, registerLocalServers } from './local-servers.js';
import { PATH_COMMAND, pathCommand, scriptPaths, untraced } from './shell-scripts.js';
import { EXIT_ENV_COMMAND, exitEnvCommand, trapCommand, trapFunctions, withExitTraps } from './shell-trap.js';
import { cmpCommand } from './shell-cmp.js';
import { xxdCommand } from './shell-xxd.js';
import { odFront } from './shell-od.js';
import { ddCommand } from './shell-dd.js';
import { bcCommand } from './shell-bc.js';
import { readlinkCommand, realpathCommand } from './shell-realpath.js';
import { nohupCommand } from './shell-nohup.js';
import { UMASK_VARIABLE, umaskCommand, umaskScope } from './shell-umask.js';
import { ulimitCommand, unlinkCommand } from './shell-limits.js';
import { BACKGROUND_COMMAND, JOB_COMMANDS, JOB_PID_VARIABLE, LAST_PID, jobControl, noJobs } from './shell-jobs.js';
import { PROCESS_COMMANDS, commandLines } from './shell-ps.js';
import { PARENT_PID, liveWriter, nextPid, processControl, sinkOf } from './shell-live.js';
import { tailFollow } from './shell-tail.js';
import { jqOrdering } from './shell-jq.js';
import { MERGED_VARIABLE, mergedRecorder } from './shell-order.js';
import { sedFront } from './shell-sed.js';
import { trFront } from './shell-tr.js';
import { timeoutFront } from './shell-timeout.js';
import { gnuMessages, wcLayout } from './shell-errors.js';
import { abortGate, catViews, commandSignal, copyMessages, createRun, envExports, gateVfs, highBytes, lsModes, sanitizedAccounting, shellOptions, sleepCommand, statFormats, versionProbe, withHashShim, wrapCommands, writeGate, xargsOptions } from './shell-wrap.js';

const BASE_PATH = '/usr/local/bin:/usr/bin:/bin:/workspace/node_modules/.bin';
const LIMITS = { maxCommandCount: 200000, maxLoopIterations: 5000000, maxCallDepth: 400 };
const JOB_LIMITS = { ...LIMITS, maxExecutionTimeMs: 2 ** 31 - 1 };
const STATE_COMMAND = '__thebird_state';
const LIST_COMMAND = '__thebird_commands';

const envObject = (ctx) => Object.fromEntries(ctx.env);
const chunkTargets = (...targets) => {
  const live = targets.filter(Boolean);
  return live.length === 0 ? undefined : (stream, text) => live.forEach((target) => target(stream, text));
};
const programEnv = (ctx) => Object.fromEntries([...ctx.env].filter(([name]) => !name.startsWith('__thebird_')));

const qjsSource = (code) => `try { const result = eval(${JSON.stringify(code)}); if (result !== undefined) console.log(String(result)); } catch (error) { console.error(String(error.name) + ': ' + String(error.message)); process.exit(1); }`;

export const createEngine = ({ cwd = '/workspace', builtins = {}, extraNames = [], vfs = new WorkspaceFS(), env = {}, jobs = noJobs, interactive = true } = {}) => {
  const state = { cwd, env: { ...env }, status: 0 };
  const servers = new Set();

  setServerListenCallback((port) => {
    servers.add(port);
    notifyLocalServers();
  });
  setServerCloseCallback((port) => {
    servers.delete(port);
    notifyLocalServers();
  });

  const result = (value) => ({ stdout: value.stdout ?? '', stderr: value.stderr ?? '', exitCode: value.exitCode ?? 0, ...(value.stdoutKind ? { stdoutKind: value.stdoutKind } : {}) });
  const builtinCommand = (name, run) => defineCommand(name, async (args, ctx) => {
    try {
      const output = await builtins[name](args, { cwd: ctx.cwd, stdin: ctx.stdin, env: programEnv(ctx), signal: commandSignal(run, ctx), exec: ctx.exec, merged: ctx.env.get(MERGED_VARIABLE) === '1' });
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
    const scoped = gateVfs(vfs, run);
    const appendLive = (path, text) => scoped.appendFileSync(path, text);
    const nodeOptions = (ctx, merged, live = liveWriter(appendLive, ctx)) => {
      const pid = Number(ctx.env.get(JOB_PID_VARIABLE)) || nextPid();
      return { vfs: scoped, cwd: ctx.cwd, env: programEnv(ctx), stdin: ctx.stdin, signal: commandSignal(run, ctx), keepAlive: interactive ? null : (program) => program.serving(), exec: ctx.exec, onChunk: chunkTargets(live?.onChunk, sinkOf(ctx), merged?.onChunk), control: processControl(ctx, pid), pid, ppid: Number(ctx.env.get(PARENT_PID)) || 1 };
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
      defineCommand('npm', async (args, ctx) => result(await runNpm({ vfs: scoped, argv: args, cwd: ctx.cwd, context: ctx }))),
      defineCommand('npx', async (args, ctx) => result(await runNpx({ vfs: scoped, argv: args, cwd: ctx.cwd, context: ctx, signal: commandSignal(run, ctx) }))),
      defineCommand('date', async (args, ctx) => result(await runDate(args, envObject(ctx)))),
      defineCommand('cmp', async (args, ctx) => result(await cmpCommand(args, ctx))),
      defineCommand('xxd', async (args, ctx) => result(await xxdCommand(args, ctx))),
      defineCommand('dd', async (args, ctx) => result(await ddCommand(args, ctx))),
      defineCommand('bc', async (args, ctx) => result(await bcCommand(args, ctx))),
      defineCommand('realpath', async (args, ctx) => result(await realpathCommand(args, ctx))),
      defineCommand('readlink', async (args, ctx) => result(await readlinkCommand(args, ctx))),
      defineCommand('nohup', async (args, ctx) => result(await nohupCommand(args, ctx))),
      defineCommand('umask', async (args, ctx) => result(await umaskCommand(args, ctx))),
      defineCommand('ulimit', async (args, ctx) => result(await ulimitCommand(args, ctx))),
      defineCommand('unlink', async (args, ctx) => result(await unlinkCommand(args, ctx))),
      ...Object.entries(JOB_COMMANDS).map(([name, internal]) => defineCommand(internal, async ([scope, ...args]) => result(await jobs.control(name, scope, args)))),
      ...PROCESS_COMMANDS.map((name) => defineCommand(name, async (args) => result(await jobs.control(name, null, args)))),
      defineCommand(BACKGROUND_COMMAND, async ([scope, text, ...definitions], ctx) => {
        const started = jobs.start({ scope, text, definitions, cwd: ctx.cwd, env: envObject(ctx), parent: run });
        if (started === null) return result(await ctx.exec([...definitions, text].join('\n'), { cwd: ctx.cwd, env: envObject(ctx) }));
        ctx.env.set(LAST_PID, String(started.pid));
        return result({});
      }),
      defineCommand(STATE_COMMAND, async (args, ctx) => {
        state.cwd = ctx.cwd;
        state.env = envObject(ctx);
        return result({ exitCode: Number(args[0]) || 0 });
      }),
      defineCommand('which', async (args, ctx) => {
        const registered = new Set(ctx.getRegisteredCommands?.() ?? []);
        const found = args.filter((arg) => !arg.startsWith('-')).map((name) => (registered.has(name) ? `/usr/bin/${name}` : null));
        const missing = found.some((entry) => entry === null);
        return result({ stdout: found.filter(Boolean).map((entry) => `${entry}\n`).join(''), exitCode: missing || found.length === 0 ? 1 : 0 });
      }),
      defineCommand('touch', async (args, ctx) => {
        let setAccess = true;
        let setModify = true;
        let create = true;
        const files = [];
        for (const arg of args) {
          if (/^-[acm]+$/.test(arg)) {
            if (arg.includes('a') && !arg.includes('m')) setModify = false;
            if (arg.includes('m') && !arg.includes('a')) setAccess = false;
            if (arg.includes('c')) create = false;
          } else if (arg === '--') continue;
          else files.push(arg);
        }
        if (files.length === 0) return result({ stderr: 'touch: missing file operand\n', exitCode: 1 });
        const now = new Date();
        let stderr = '';
        for (const file of files) {
          const path = posix.resolve(ctx.cwd, file);
          if (!(await ctx.fs.exists(path))) {
            if (!create) continue;
            try {
              await ctx.fs.writeFile(path, '');
            } catch {
              stderr += `touch: cannot touch '${file}': No such file or directory\n`;
              continue;
            }
          }
          const info = await ctx.fs.stat(path);
          await ctx.fs.utimes(path, setAccess ? now : new Date(info.atime ?? info.mtime), setModify ? now : info.mtime);
        }
        return result({ stderr, exitCode: stderr ? 1 : 0 });
      }),
      defineCommand(LIST_COMMAND, async (args, ctx) => result({ stdout: `${(ctx.getRegisteredCommands?.() ?? []).join('\n')}\n` })),
      ...Object.keys(builtins).map((name) => builtinCommand(name, run)),
    ];
  };

  const build = (run) => {
    const frames = [];
    const bash = new Bash({
      fs: writeGate(new WorkspaceAdapter(vfs, () => self.commands(), [STATE_COMMAND, LIST_COMMAND, PATH_COMMAND, EXIT_ENV_COMMAND, BACKGROUND_COMMAND, ...Object.values(JOB_COMMANDS)]), run),
      cwd,
      env: { HOME: '/workspace', USER: 'user', PATH: BASE_PATH, SHELL: '/bin/bash', NODE_ENV: 'development', TERM: 'xterm-256color', [UMASK_VARIABLE]: '0022' },
      customCommands: commandsFor(run),
      executionLimits: interactive ? LIMITS : JOB_LIMITS,
    });
    wrapCommands(bash, [commandLines, sanitizedAccounting, shellOptions((script, options) => bash.exec(script, options)), envExports, catViews, copyMessages, gnuMessages, wcLayout, lsModes, statFormats, xargsOptions, odFront, sedFront, trFront, timeoutFront, highBytes, versionProbe(), umaskScope, tailFollow(run), jqOrdering, abortGate(run)]);
    const exec = bash.exec.bind(bash);
    bash.exec = withExitTraps(frames, (script, options) => exec(script, { rawScript: true, ...options }));
    bash.registerCommand(defineCommand(PATH_COMMAND, pathCommand(bash.commands)));
    bash.registerCommand(defineCommand('trap', trapCommand(frames)));
    bash.registerCommand(defineCommand(EXIT_ENV_COMMAND, exitEnvCommand(frames)));
    bash.registerTransformPlugin(scriptPaths);
    bash.registerTransformPlugin(trapFunctions(frames));
    bash.registerTransformPlugin(jobControl(interactive));
    return bash;
  };

  let names = [];
  let self = null;
  let parser = null;
  const loadNames = async () => {
    const listed = await build(createRun(undefined)).exec(LIST_COMMAND);
    names = listed.stdout.split('\n').filter((name) => name && !name.startsWith('__thebird_'));
  };

  const pathFor = (dir) => `${dir}/node_modules/.bin:${BASE_PATH}`;

  self = {
    vfs,
    async ready() {
      await loadNames();
    },
    async exec(line, { signal, env = {}, status = state.status, run = createRun(signal) } = {}) {
      const prefix = status === 0 ? '' : `(exit ${status})\n`;
      let response;
      try {
        response = await Promise.race([build(run).exec(`${prefix}${withHashShim(line)}\n${STATE_COMMAND} $?`, {
          cwd: state.cwd,
          env: { ...state.env, ...env, PATH: pathFor(state.cwd) },
          signal: run.signal,
        }), run.hardStop]);
      } finally {
        run.release();
      }
      return { exitCode: response.exitCode, stdout: untraced(response.stdout), stderr: untraced(response.stderr), cwd: state.cwd };
    },
    statements(text) {
      parser ??= new Bash();
      try {
        return parser.transform(text).ast.statements;
      } catch {
        return null;
      }
    },
    cwd: () => state.cwd,
    fork: (at = {}) => createEngine({ cwd: at.cwd ?? state.cwd, builtins, extraNames, vfs, env: at.env ?? state.env, jobs, interactive: false }),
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
      server.close();
      return true;
    },
    async request(port, { method = 'GET', path = '/', headers = {}, body = '' } = {}) {
      const server = getServer(port);
      if (!server) throw new Error(`nothing is listening on port ${port}`);
      const reply = await server.handleRequest(method, path, headers, body);
      const bytes = reply.body instanceof Uint8Array ? reply.body : new TextEncoder().encode(String(reply.body ?? ''));
      return { status: reply.statusCode, headers: reply.headers, body: new TextDecoder().decode(bytes) };
    },
  };
  registerLocalServers(self);
  return self;
};

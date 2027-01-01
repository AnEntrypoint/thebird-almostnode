import { Bash, defineCommand } from './vendor/engine-deps/deps.js';
import { getServer, getAllServers, setServerCloseCallback, setServerListenCallback } from './engine/index.js';
import { WorkspaceAdapter, WorkspaceFS, keepFolders } from './node-fs.js';
import { runNode } from './node-run.js';
import { runDate } from './shell-date.js';
import { runNpm, runNpx } from './node-npm.js';
import { posix } from 'gm-lib';
import { notifyLocalServers, registerLocalServers } from './local-servers.js';
import { PATH_COMMAND, pathCommand, scriptPaths, untraced } from './shell-scripts.js';
import { liveOutput } from './shell-live.js';
import { EXIT_ENV_COMMAND, exitEnvCommand, trapCommand, trapFunctions, withExitTraps } from './shell-trap.js';
import { cmpCommand } from './shell-cmp.js';
import { xxdCommand } from './shell-xxd.js';
import { tarCommand, unzipCommand, zipCommand } from './shell-archive.js';
import { patchCommand } from './shell-patch.js';
import { makeCommand } from './shell-make.js';
import { nohupCommand } from './shell-nohup.js';
import { umaskCommand } from './shell-umask.js';
import { BACKGROUND_COMMAND, JOB_COMMANDS, LAST_PID, jobControl, noJobs } from './shell-jobs.js';
import { abortGate, catViews, createRun, envExports, gateVfs, highBytes, lsModes, odFormats, shellOptions, sleepCommand, versionProbe, withHashShim, wrapCommands, writeGate } from './shell-wrap.js';

const BASE_PATH = '/usr/local/bin:/usr/bin:/bin:/workspace/node_modules/.bin';
const LIMITS = { maxCommandCount: 200000, maxLoopIterations: 5000000, maxCallDepth: 400 };
const STATE_COMMAND = '__thebird_state';
const LIST_COMMAND = '__thebird_commands';

const envObject = (ctx) => Object.fromEntries(ctx.env);

let ambient = {};
export const setAmbientEnv = (next) => {
  ambient = { ...next };
};

const qjsSource = (code) => `try { const result = eval(${JSON.stringify(code)}); if (result !== undefined) console.log(String(result)); } catch (error) { console.error(String(error.name) + ': ' + String(error.message)); process.exit(1); }`;

export const createEngine = ({ cwd = '/workspace', builtins = {}, extraNames = [], vfs = new WorkspaceFS(), env = {}, unset = [], jobs = noJobs, interactive = true, carried = null } = {}) => {
  const state = { cwd, env: { ...env }, unset: new Set(unset), status: 0 };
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
      const output = await builtins[name](args, { cwd: ctx.cwd, stdin: ctx.stdin, piped: ctx.stdinProvided, env: envObject(ctx), signal: run.children, exec: ctx.exec });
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
    const nodeOptions = (ctx) => ({ vfs: scoped, cwd: ctx.cwd, env: envObject(ctx), stdin: ctx.stdin, signal: run.children, keepAlive: () => false, exec: ctx.exec });
    return [
      defineCommand('sleep', sleepCommand(run)),
      defineCommand('node', async (args, ctx) => result(await runNode({ ...nodeOptions(ctx), argv: args }))),
      defineCommand('qjs', async (args, ctx) => {
        if (args.length !== 2 || args[0] !== '-e') return result({ stderr: 'usage: qjs -e <code>\n', exitCode: 1 });
        return result(await runNode({ ...nodeOptions(ctx), argv: ['-e', qjsSource(args[1])] }));
      }),
      defineCommand('npm', async (args, ctx) => result(await runNpm({ vfs: scoped, argv: args, cwd: ctx.cwd, context: ctx }))),
      defineCommand('npx', async (args, ctx) => result(await runNpx({ vfs: scoped, argv: args, cwd: ctx.cwd, context: ctx, signal: run.children }))),
      defineCommand('date', async (args, ctx) => result(await runDate(args, envObject(ctx)))),
      defineCommand('cmp', async (args, ctx) => result(await cmpCommand(args, ctx))),
      defineCommand('xxd', async (args, ctx) => result(await xxdCommand(args, ctx))),
      ...Object.entries({ tar: tarCommand, zip: zipCommand, unzip: unzipCommand, patch: patchCommand, make: makeCommand }).map(([name, run]) => defineCommand(name, async (args, ctx) => result(await run(args, ctx)))),
      defineCommand('nohup', async (args, ctx) => result(await nohupCommand(args, ctx))),
      defineCommand('umask', async (args) => result(await umaskCommand(args))),
      ...Object.entries(JOB_COMMANDS).map(([name, internal]) => defineCommand(internal, async ([scope, ...args]) => result(await jobs.control(name, scope, args)))),
      defineCommand(BACKGROUND_COMMAND, async ([scope, text, ...definitions], ctx) => {
        const started = jobs.start({ scope, text, definitions, cwd: ctx.cwd, env: envObject(ctx), parent: run });
        if (started === null) return result(await ctx.exec([...definitions, text].join('\n'), { cwd: ctx.cwd, env: envObject(ctx) }));
        ctx.env.set(LAST_PID, String(started.pid));
        return result({});
      }),
      defineCommand(STATE_COMMAND, async (args, ctx) => {
        state.cwd = ctx.cwd;
        const seen = envObject(ctx);
        for (const name of state.unset) if (name in seen) state.unset.delete(name);
        for (const [name, value] of Object.entries(run.inherited ?? {})) {
          if (!(name in seen)) state.unset.add(name);
          else if (seen[name] === value) delete seen[name];
        }
        state.env = seen;
        if (args.length > 1) carried?.keep(args[1]);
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

  const carriedFunctions = () => {
    let execs = 0;
    return {
      name: 'thebird-carried-functions',
      transform({ ast }) {
        execs += 1;
        if (execs === 1) carried.collect(ast, state.cwd);
        return { ast };
      },
    };
  };

  const build = (run) => {
    const frames = [];
    const bash = new Bash({
      fs: writeGate(new WorkspaceAdapter(vfs, () => self.commands(), [STATE_COMMAND, LIST_COMMAND, PATH_COMMAND, EXIT_ENV_COMMAND, BACKGROUND_COMMAND, ...Object.values(JOB_COMMANDS)]), run),
      cwd,
      env: { HOME: '/workspace', USER: 'user', PATH: BASE_PATH, SHELL: '/bin/bash', NODE_ENV: 'development', TERM: 'xterm-256color', EDITOR: 'nano', PAGER: 'less' },
      customCommands: commandsFor(run),
      executionLimits: LIMITS,
    });
    wrapCommands(bash, [shellOptions((script, options) => bash.exec(script, options)), envExports, catViews, keepFolders, lsModes, odFormats, highBytes, versionProbe(), abortGate(run)]);
    const exec = bash.exec.bind(bash);
    bash.exec = withExitTraps(frames, (script, options) => exec(script, { rawScript: true, ...options }));
    bash.registerCommand(defineCommand(PATH_COMMAND, pathCommand(bash.commands)));
    bash.registerCommand(defineCommand('trap', trapCommand(frames)));
    bash.registerCommand(defineCommand(EXIT_ENV_COMMAND, exitEnvCommand(frames)));
    bash.registerTransformPlugin(scriptPaths);
    bash.registerTransformPlugin(trapFunctions(frames));
    bash.registerTransformPlugin(liveOutput(interactive));
    bash.registerTransformPlugin(jobControl(interactive));
    if (carried) bash.registerTransformPlugin(carriedFunctions());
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
  const inherited = () => Object.fromEntries(Object.entries(ambient).filter(([name]) => !state.unset.has(name)));

  self = {
    vfs,
    async ready() {
      await loadNames();
    },
    async exec(line, { signal, env = {}, stdin, status = state.status, run = createRun(signal) } = {}) {
      const prefix = status === 0 ? '' : `(exit ${status})\n`;
      let response;
      run.inherited = inherited();
      try {
        response = await Promise.race([build(run).exec(`${carried?.prelude() ?? ''}${prefix}${withHashShim(line)}\n${STATE_COMMAND} $?${carried ? ' "$(declare -F)"' : ''}`, {
          cwd: state.cwd,
          env: { ...run.inherited, ...state.env, ...env, PATH: pathFor(state.cwd) },
          signal: run.signal,
          ...(stdin !== undefined && { stdin }),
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
    environment: () => ({ ...inherited(), ...state.env, PATH: pathFor(state.cwd) }),
    fork: (at = {}) => createEngine({ cwd: at.cwd ?? state.cwd, builtins, extraNames, vfs, env: at.env ?? state.env, unset: state.unset, jobs, interactive: false, carried: carried && { prelude: carried.prelude, collect() {}, keep() {} } }),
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

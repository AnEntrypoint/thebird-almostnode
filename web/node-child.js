import base from './engine/shims/child_process.js';
import { builtinModules } from './engine/index.js';
import { adopt, nativeSetTimeout } from './node-activity.js';
import { PARENT_PID, nextPid, openSink } from './shell-live.js';
import { JOB_PID_VARIABLE } from './shell-jobs.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { decodeBytes, encodeText, wholeText } from './byte-text.js';

const PROMISIFY = Symbol.for('nodejs.util.promisify.custom');
const SAFE = /^[\w./:=@%+,-]+$/;

export const shellQuote = (arg) => {
  const text = String(arg);
  return text !== '' && SAFE.test(text) ? text : `'${text.replace(/'/g, `'\\''`)}'`;
};

const splitArgs = (args, options, callback) => {
  if (typeof args === 'function') return { args: [], options: {}, callback: args };
  if (!Array.isArray(args)) return typeof options === 'function' ? { args: [], options: args ?? {}, callback: options } : { args: [], options: args ?? {}, callback };
  if (typeof options === 'function') return { args, options: {}, callback: options };
  return { args, options: options ?? {}, callback };
};

const failure = (line, { stdout, stderr, exitCode }) => Object.assign(new Error(`Command failed: ${line}\n${stderr}`), { code: exitCode, killed: false, signal: null, cmd: line, stdout, stderr });

const bufferOf = (text) => globalThis.Buffer.from(encodeText(text));

const outputIn = (text, encoding) => {
  if (encoding === null || encoding === 'buffer') return bufferOf(text);
  return bufferOf(text).toString(encoding ?? 'utf8');
};

const NODE_COMMAND = /^(?:.*\/)?node$/;
const SIGNAL_NAMES = { 1: 'SIGHUP', 2: 'SIGINT', 3: 'SIGQUIT', 9: 'SIGKILL', 10: 'SIGUSR1', 12: 'SIGUSR2', 15: 'SIGTERM' };

const blocking = (name, instead) => () => {
  throw new Error(`child_process.${name} is not available in the in-page node: a page program cannot wait for a command synchronously, so use ${instead === 'spawn' ? 'spawn, which runs' : `${instead} or util.promisify(${instead}), which run`} the command in the calling shell`);
};

export const createChildProcess = ({ run, cwd, env, pid }) => {
  const { Readable, Writable } = builtinModules.stream;
  let running = 0;
  const start = (line, file, argv, options, done, live = false) => {
    const child = new base.ChildProcess();
    const childPid = nextPid();
    child.pid = childPid;
    const inScope = adopt((work) => work());
    const later = () => new Promise((resolve) => nativeSetTimeout(resolve, 0));
    const streamed = { stdout: '', stderr: '' };
    const queued = [];
    const flush = () => {
      for (const [stream, text] of queued.splice(0)) {
        streamed[stream] += text;
        child[stream].push(bufferOf(text));
      }
    };
    const sink = openSink(live ? (stream, text) => {
      queued.push([stream, text]);
      nativeSetTimeout(() => inScope(flush), 0);
    } : null);
    let finished = false;
    let terminatedBy = null;
    child.kill = (name = 'SIGTERM') => {
      if (finished) return false;
      if (name === 0) return true;
      const signalName = typeof name === 'number' ? SIGNAL_NAMES[name] ?? 'SIGTERM' : String(name);
      const outcome = sink.kill(signalName);
      if (!outcome) return false;
      child.killed = true;
      if (outcome === 'terminated') terminatedBy = signalName;
      return true;
    };
    const rest = (stream, text) => {
      const seen = wholeText(streamed[stream]);
      return seen === '' ? text : text.startsWith(seen) ? text.slice(seen.length) : '';
    };
    child.stdout = new Readable({ read() {} });
    child.stderr = new Readable({ read() {} });
    const input = [];
    child.stdin = new Writable({
      write: (chunk, encoding, next) => {
        input.push(typeof chunk === 'string' ? globalThis.Buffer.from(chunk, encoding) : globalThis.Buffer.from(chunk));
        next();
      },
    });
    const ended = new Promise((resolve) => child.stdin.on('finish', resolve));
    child.spawnfile = file;
    child.spawnargs = argv;
    running += 1;
    (async () => {
      let result;
      try {
        await later();
        if (input.length > 0 && !child.stdin.writableFinished) await ended;
        const stdin = decodeBytes(globalThis.Buffer.concat(input));
        result = await run(line, { cwd: options.cwd ?? cwd(), env: { ...(options.env ?? env()), ...sink.env, [JOB_PID_VARIABLE]: String(childPid), [PARENT_PID]: String(pid()), [MERGED_VARIABLE]: '' }, stdin });
      } catch (error) {
        inScope(() => {
          child.emit('error', error);
          done?.(error, '', '');
        });
        return;
      } finally {
        finished = true;
        sink.close();
        inScope(flush);
        running -= 1;
      }
      const stdout = wholeText(result.stdout ?? '');
      const stderr = wholeText(result.stderr ?? '');
      const code = terminatedBy ? null : result.exitCode;
      inScope(() => {
        const stdoutRest = rest('stdout', stdout);
        const stderrRest = rest('stderr', stderr);
        if (stdoutRest) child.stdout.push(bufferOf(stdoutRest));
        child.stdout.push(null);
        if (stderrRest) child.stderr.push(bufferOf(stderrRest));
        child.stderr.push(null);
        child.exitCode = code;
        child.signalCode = terminatedBy;
        child.emit('exit', code, terminatedBy);
      });
      await later();
      inScope(() => {
        child.emit('close', code, terminatedBy);
        const shown = { stdout: outputIn(stdout, options.encoding), stderr: outputIn(stderr, options.encoding) };
        done?.(code === 0 ? null : Object.assign(failure(line, { ...shown, exitCode: code }), { killed: terminatedBy !== null, signal: terminatedBy }), shown.stdout, shown.stderr);
      });
    })();
    return child;
  };
  const exec = (command, options, callback) => {
    const parsed = splitArgs([], options, callback);
    return start(command, '/bin/sh', ['/bin/sh', '-c', command], parsed.options, parsed.callback);
  };
  const execFile = (file, args, options, callback) => {
    const parsed = splitArgs(args, options, callback);
    const line = parsed.options.shell ? [file, ...parsed.args].join(' ') : [file, ...parsed.args].map(shellQuote).join(' ');
    return start(line, file, [file, ...parsed.args], parsed.options, parsed.callback);
  };
  const spawn = (command, args, options) => {
    const parsed = splitArgs(args, options);
    const line = parsed.options.shell ? [command, ...parsed.args].join(' ') : [command, ...parsed.args].map(shellQuote).join(' ');
    return start(line, command, [command, ...parsed.args], parsed.options, undefined, !parsed.options.shell && NODE_COMMAND.test(command));
  };
  const promised = (run) => (...args) => new Promise((resolve, reject) => {
    run(...args, (error, stdout, stderr) => (error ? reject(error) : resolve({ stdout, stderr })));
  });
  exec[PROMISIFY] = promised(exec);
  execFile[PROMISIFY] = (file, args, options) => promised(execFile)(file, args ?? [], options ?? {});
  const module = { ...base, exec, execFile, spawn, execSync: blocking('execSync', 'exec'), execFileSync: blocking('execFileSync', 'execFile'), spawnSync: blocking('spawnSync', 'spawn') };
  delete module.default;
  module.default = module;
  return { module, busy: () => running > 0 };
};

import base from './engine/shims/child_process.js';
import { builtinModules } from './engine/index.js';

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

const blocking = (name, instead) => () => {
  throw new Error(`child_process.${name} is not available in the in-page node: a page program cannot wait for a command synchronously, so use ${instead === 'spawn' ? 'spawn, which runs' : `${instead} or util.promisify(${instead}), which run`} the command in the calling shell`);
};

export const createChildProcess = ({ run, cwd, env }) => {
  const { Readable, Writable } = builtinModules.stream;
  let running = 0;
  const start = (line, file, argv, options, done) => {
    const child = new base.ChildProcess();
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
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (input.length > 0 && !child.stdin.writableFinished) await ended;
        const stdin = globalThis.Buffer.concat(input).toString('utf8');
        result = await run(line, { cwd: options.cwd ?? cwd(), env: options.env ?? env(), stdin });
      } catch (error) {
        child.emit('error', error);
        done?.(error, '', '');
        return;
      } finally {
        running -= 1;
      }
      const stdout = result.stdout ?? '';
      const stderr = result.stderr ?? '';
      if (stdout) child.stdout.push(globalThis.Buffer.from(stdout));
      child.stdout.push(null);
      if (stderr) child.stderr.push(globalThis.Buffer.from(stderr));
      child.stderr.push(null);
      child.exitCode = result.exitCode;
      child.emit('exit', result.exitCode, null);
      await new Promise((resolve) => setTimeout(resolve, 0));
      child.emit('close', result.exitCode, null);
      done?.(result.exitCode === 0 ? null : failure(line, { stdout, stderr, exitCode: result.exitCode }), stdout, stderr);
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
    return start(line, command, [command, ...parsed.args], parsed.options);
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

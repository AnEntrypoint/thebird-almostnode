import { builtinModules } from './engine/index.js';
import { MAX_BUFFER, execArgs, execFileArgs, limitOptions, stdioPlan } from './child-options.js';
import { ERRNO, findProgram } from './child-program.js';
import { argTypeError } from './node-errors.js';
import { decodeBytes } from './byte-text.js';
import { umaskSync, writeSync } from './shims/fs.js';
import { canWait, runAndWait } from './sync-helper.js';

const INSTEAD = { spawnSync: 'spawn, which runs', execSync: 'exec or util.promisify(exec), which run', execFileSync: 'execFile or util.promisify(execFile), which run' };

const joined = (chunks) => globalThis.Buffer.concat(chunks);

export const createSyncChildren = ({ program, fs, input, write, spawnOptions, isStream, remaining, stopped }) => {
  const inputOf = (settings, plan) => plan.map((entry, at) => {
    const given = at === 0 && settings.input ? settings.input : entry.input;
    if (given == null) return null;
    if (ArrayBuffer.isView(given)) return new Uint8Array(given.buffer, given.byteOffset, given.byteLength).slice();
    if (typeof given === 'string') return new Uint8Array(globalThis.Buffer.from(given, settings.encoding));
    throw argTypeError(`options.stdio[${at}]`, 'of type string or an instance of Buffer, TypedArray, or DataView', given);
  });

  const stdinOf = (entry, given) => {
    if (entry.type === 'pipe') return { bytes: given ?? new Uint8Array(0) };
    if (entry.type !== 'fd' || entry.fd === 1 || entry.fd === 2) return { bytes: null };
    if (entry.fd === 0) return { bytes: new Uint8Array(input().take()), source: input() };
    const chunks = [];
    for (;;) {
      const chunk = globalThis.Buffer.alloc(65536);
      const size = fs().readSync(entry.fd, chunk, 0, chunk.length, null);
      if (size === 0) return { bytes: new Uint8Array(joined(chunks)) };
      chunks.push(chunk.subarray(0, size));
    }
  };

  const targetOf = (entry) => {
    if (entry.type === 'pipe') {
      const chunks = [];
      return { write: (bytes) => chunks.push(bytes), output: () => joined(chunks) };
    }
    if (entry.type === 'stream') return { write: (bytes) => entry.stream.write(globalThis.Buffer.from(bytes)), output: () => null };
    if (entry.type !== 'fd') return { write: () => {}, output: () => null };
    if (entry.fd <= 2) return { write: (bytes) => write[entry.fd]?.(decodeBytes(bytes)), output: () => null };
    if (fs().fstatSync(entry.fd).isCharacterDevice()) return { write: () => {}, output: () => null };
    return { write: (bytes) => writeSync(entry.fd, bytes), output: () => null };
  };

  const failed = (settings, code) => {
    const syscall = `spawnSync ${settings.file}`;
    return Object.assign(new Error(`${syscall} ${code}`), { errno: ERRNO[code], code, syscall, path: settings.file, spawnargs: settings.args.slice(1) });
  };

  const spawnSettings = (settings) => {
    const killSignal = limitOptions(settings) ?? 'SIGTERM';
    const { plan } = stdioPlan(settings.stdio || 'pipe', { inspect: builtinModules.util.inspect, isStream, sync: true });
    const inputs = inputOf(settings, plan);
    const env = Object.fromEntries(settings.envPairs.map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]));
    const cwd = settings.cwd == null ? program().cwd() : builtinModules.path.resolve(program().cwd(), settings.cwd);
    const missing = settings.cwd != null && fs().statSync(cwd, { throwIfNoEntry: false })?.isDirectory() !== true;
    const { code } = missing ? { code: 'ENOENT' } : findProgram(fs(), settings.file, env.PATH, cwd);
    if (code) return { error: failed(settings, code), status: null, signal: null, output: null, pid: 0, stdout: undefined, stderr: undefined };
    const targets = plan.map((entry, at) => (at === 0 ? { output: () => null } : targetOf(entry)));
    const { bytes, source } = stdinOf(plan[0], inputs[0]);
    const same = plan[1].type === 'fd' && plan[2].type === 'fd' && plan[1].fd === plan[2].fd;
    const shown = (at) => (plan[at].type === 'ignore' ? 'ignore' : same ? 1 : at);
    const outcome = runAndWait({
      file: settings.file,
      args: settings.args,
      cwd,
      envPairs: settings.envPairs,
      input: bytes,
      stdio: [bytes === null ? 'ignore' : 0, shown(1), shown(2)],
      counted: [1, 2].filter((at) => plan[at].type === 'pipe'),
      timeout: settings.timeout ?? 0,
      killSignal,
      maxBuffer: settings.maxBuffer ?? 0,
      umask: umaskSync().toString(8).padStart(4, '0'),
      pid: program().pid,
    }, { receive: (fd, chunk) => targets[fd].write(chunk), remaining });
    if (outcome.stopped) stopped(outcome.stopped);
    if (outcome.input) source?.putBack?.(outcome.input);
    const output = targets.map((target) => target.output());
    if (settings.encoding && settings.encoding !== 'buffer') output.forEach((value, at) => {
      if (value) output[at] = value.toString(settings.encoding);
    });
    return { ...(outcome.problem ? { error: failed(settings, outcome.problem) } : {}), status: outcome.status, signal: outcome.signal, output, pid: outcome.pid, stdout: output[1], stderr: output[2] };
  };

  const refuseIn = (name) => {
    if (!canWait()) throw new Error(`child_process.${name} is not available in the in-page node: waiting for a command synchronously needs a cross-origin isolated page, so use ${INSTEAD[name]} the command in the calling shell`);
  };

  const start = (name, file, args, options) => {
    const settings = { __proto__: null, maxBuffer: MAX_BUFFER, ...spawnOptions(file, args, options) };
    refuseIn(name);
    return spawnSettings(settings);
  };

  const outputOf = (result, options, command) => {
    if (!options.stdio && result.stderr) program().stderr.write(result.stderr);
    if (result.error) throw Object.assign(result.error, result);
    if (result.status === 0) return result.stdout;
    const stderr = result.stderr?.length > 0 ? `\n${result.stderr.toString()}` : '';
    throw Object.assign(new Error(`Command failed: ${command}${stderr}`), result);
  };

  function spawnSync(file, args, options) {
    return start('spawnSync', file, args, options);
  }

  function execFileSync(file, args, options) {
    const parsed = execFileArgs(file, args, options);
    const result = start('execFileSync', parsed.file, parsed.args, parsed.options);
    return outputOf(result, parsed.options, [parsed.options.argv0 || parsed.file, ...parsed.args].join(' '));
  }

  function execSync(command, options) {
    const parsed = execArgs(command, options, null);
    return outputOf(start('execSync', parsed.file, parsed.options), parsed.options, command);
  }

  return { spawnSync, execSync, execFileSync };
};

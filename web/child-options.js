import { argTypeError, argValueError, booleanArg, callbackArg, codedError, rangeError } from './node-errors.js';
import { pathName } from './node-fs-api.js';
import { signalNamed } from './signals.js';

export const MAX_BUFFER = 1024 * 1024;
const NO_NULLS = 'must be a string without null bytes';

export const stringArg = (value, name) => {
  if (typeof value !== 'string') throw argTypeError(name, 'of type string', value);
  return value;
};

export const objectArg = (value, name) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw argTypeError(name, 'of type object', value);
  return value;
};

export const arrayArg = (value, name) => {
  if (!Array.isArray(value)) throw argTypeError(name, 'an instance of Array', value);
  return value;
};

export const withoutNulls = (value, name) => {
  if (typeof value === 'string' && value.includes('\0')) throw argValueError(name, value, NO_NULLS);
  return value;
};

const listWithoutNulls = (list, name) => list.forEach((item, at) => withoutNulls(item, `${name}[${at}]`));

const timeoutArg = (value) => {
  if (value != null && !(Number.isInteger(value) && value >= 0)) throw rangeError('timeout', 'an unsigned integer', value);
};

const maxBufferArg = (value) => {
  if (value != null && !(typeof value === 'number' && value >= 0)) throw rangeError('options.maxBuffer', 'a positive number', value);
};

export const validSignal = (signal) => {
  const name = typeof signal === 'number' || typeof signal === 'string' ? signalNamed(signal) : null;
  if (name === null) throw codedError(TypeError, 'ERR_UNKNOWN_SIGNAL', `Unknown signal: ${signal}`);
  return name;
};

const killSignalArg = (signal) => {
  if (typeof signal === 'string' || typeof signal === 'number') return validSignal(signal);
  if (signal != null) throw argTypeError('options.killSignal', 'one of type string or number', signal);
  return undefined;
};

const abortSignalArg = (signal) => {
  if (signal !== undefined && (signal === null || typeof signal !== 'object' || !('aborted' in signal))) throw argTypeError('options.signal', 'an instance of AbortSignal', signal);
};

const isInt32 = (value) => value === (value | 0);

const checked = (options, name, check) => {
  if (options[name] != null) check(options[name], `options.${name}`);
};

const int32Arg = (value, name) => {
  if (!isInt32(value)) throw argTypeError(name, 'int32', value);
};

const argumentName = (value, name) => withoutNulls(stringArg(value, name), name);

export const createSpawnOptions = (program) => {
  let warned = false;
  const environment = (given) => {
    const source = given || program().env;
    const pairs = [];
    for (const key in source) {
      const value = source[key];
      if (value === undefined) continue;
      withoutNulls(key, `options.env['${key}']`);
      withoutNulls(value, `options.env['${key}']`);
      pairs.push(`${key}=${value}`);
    }
    return pairs;
  };
  const spawnOptions = (file, args, options) => {
    argumentName(file, 'file');
    if (file.length === 0) throw argValueError('file', file, 'cannot be empty');
    let words = [];
    if (Array.isArray(args)) words = [...args];
    else if (args != null) {
      if (typeof args !== 'object') throw argTypeError('args', 'of type object', args);
      options = args;
    }
    listWithoutNulls(words, 'args');
    if (options !== undefined) objectArg(options, 'options');
    const settings = { __proto__: null, ...options };
    const cwd = settings.cwd == null ? settings.cwd : pathName(settings.cwd, 'options.cwd');
    checked(settings, 'detached', booleanArg);
    checked(settings, 'uid', int32Arg);
    checked(settings, 'gid', int32Arg);
    if (settings.shell != null && typeof settings.shell !== 'boolean' && typeof settings.shell !== 'string') throw argTypeError('options.shell', 'one of type boolean or string', settings.shell);
    checked(settings, 'argv0', argumentName);
    checked(settings, 'windowsHide', booleanArg);
    checked(settings, 'windowsVerbatimArguments', booleanArg);
    if (settings.shell) {
      withoutNulls(settings.shell, 'options.shell');
      if (words.length > 0 && !warned) {
        warned = true;
        program().emitWarning('Passing args to a child process with shell option true can lead to security vulnerabilities, as the arguments are not escaped, only concatenated.', 'DeprecationWarning', 'DEP0190');
      }
      words = ['-c', [file, ...words].join(' ')];
      file = typeof settings.shell === 'string' ? settings.shell : '/bin/sh';
    }
    return {
      __proto__: null,
      ...settings,
      args: [typeof settings.argv0 === 'string' ? settings.argv0 : file, ...words],
      cwd,
      detached: Boolean(settings.detached),
      envPairs: environment(settings.env),
      file,
      windowsHide: Boolean(settings.windowsHide),
      windowsVerbatimArguments: Boolean(settings.windowsVerbatimArguments),
    };
  };
  return { spawnOptions };
};

export const limitOptions = (options) => {
  timeoutArg(options.timeout);
  maxBufferArg(options.maxBuffer);
  return killSignalArg(options.killSignal);
};

export const runOptions = (options) => {
  timeoutArg(options.timeout);
  abortSignalArg(options.signal);
  return killSignalArg(options.killSignal);
};

export const execArgs = (command, options, callback) => {
  argumentName(command, 'command');
  if (typeof options === 'function') {
    callback = options;
    options = undefined;
  }
  const settings = { __proto__: null, ...options };
  settings.shell = typeof settings.shell === 'string' ? settings.shell : true;
  return { file: command, options: settings, callback };
};

export const execFileArgs = (file, args, options, callback) => {
  let words = args;
  if (Array.isArray(words)) words = [...words];
  else if (words != null && typeof words === 'object') {
    callback = options;
    options = words;
    words = null;
  } else if (typeof words === 'function') {
    callback = words;
    options = null;
    words = null;
  }
  if (typeof options === 'function') callback = options;
  else if (options != null) objectArg(options, 'options');
  const settings = typeof options === 'function' ? {} : options ?? {};
  if (callback != null) callbackArg(callback, 'callback');
  if (settings.argv0 != null) argumentName(settings.argv0, 'options.argv0');
  return { file, args: words ?? [], options: settings, callback };
};

export const forkArgs = (modulePath, args, options, program) => {
  const path = pathName(modulePath, 'modulePath');
  let words = args;
  if (words == null) words = [];
  else if (typeof words === 'object' && !Array.isArray(words)) {
    options = words;
    words = [];
  } else arrayArg(words, 'args');
  if (options != null) objectArg(options, 'options');
  const settings = { __proto__: null, ...options, shell: false };
  settings.execPath ||= program.execPath;
  withoutNulls(settings.execPath, 'options.execPath');
  const execArgv = settings.execArgv || program.execArgv;
  listWithoutNulls(execArgv, 'options.execArgv');
  if (typeof settings.stdio === 'string') settings.stdio = stdioList(settings.stdio, 'ipc');
  else if (!Array.isArray(settings.stdio)) settings.stdio = stdioList(settings.silent ? 'pipe' : 'inherit', 'ipc');
  else if (!settings.stdio.includes('ipc')) throw codedError(Error, 'ERR_CHILD_PROCESS_IPC_REQUIRED', "Forked processes must have an IPC channel, missing value 'ipc' in options.stdio");
  return { file: settings.execPath, args: [...execArgv, path, ...words], options: settings };
};

const stdioList = (stdio, channel) => {
  const extra = channel ? [channel] : [];
  if (stdio === 'ignore' || stdio === 'overlapped' || stdio === 'pipe') return [stdio, stdio, stdio, ...extra];
  if (stdio === 'inherit') return [0, 1, 2, ...extra];
  throw argValueError('stdio', stdio);
};

export const stdioPlan = (given, { inspect, isStream, sync = false }) => {
  const list = typeof given === 'string' ? stdioList(given) : given;
  if (!Array.isArray(list)) throw argValueError('stdio', list);
  while (list.length < 3) list.push(undefined);
  let channel = null;
  const plan = list.map((item, at) => {
    const entry = item ?? (at < 3 ? 'pipe' : 'ignore');
    if (entry === 'ignore') return { type: 'ignore' };
    if (entry === 'pipe' || entry === 'overlapped' || (typeof entry === 'number' && entry < 0)) return { type: 'pipe' };
    if (entry === 'ipc') {
      if (sync) throw codedError(Error, 'ERR_IPC_SYNC_FORK', 'IPC cannot be used with synchronous forks');
      if (channel !== null) throw codedError(Error, 'ERR_IPC_ONE_PIPE', 'Child process can have only one IPC pipe');
      channel = at;
      return { type: 'ipc' };
    }
    if (entry === 'inherit') return { type: 'fd', fd: at };
    if (typeof entry === 'number') return { type: 'fd', fd: entry };
    if (typeof entry.fd === 'number') return { type: 'fd', fd: entry.fd };
    if (isStream(entry)) return { type: 'stream', stream: entry };
    if (sync && (typeof entry === 'string' || ArrayBuffer.isView(entry))) return { type: 'pipe', input: entry };
    if (typeof entry === 'string' || ArrayBuffer.isView(entry)) throw codedError(TypeError, 'ERR_INVALID_SYNC_FORK_INPUT', `Asynchronous forks do not support Buffer, TypedArray, DataView or string input: ${inspect(entry)}`);
    throw argValueError('stdio', entry);
  });
  return { plan, channel };
};

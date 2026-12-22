import { asStdin, stdinBytes, textBytes } from './shell-bytes.js';

export const derived = (ctx, own) => Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(ctx), ...Object.getOwnPropertyDescriptors(own) });

export const childInput = (ctx) => ({ stdin: ctx.stdin, stdinKind: 'bytes' });

export const inputText = (raw) => new TextDecoder().decode(stdinBytes(raw ?? ''));

const positionals = (args, valued) => args.filter((arg, at) => arg === '-' || (!arg.startsWith('-') && !valued.includes(args[at - 1])));
const fromFiles = (valued, least = 1) => (args) => {
  const names = positionals(args, valued);
  return names.length >= least && !names.includes('-') ? 0 : null;
};

const TAKEN = {
  rg: fromFiles(['-A', '-B', '-C', '-g', '-t', '-T', '-m', '-M', '-r', '--glob', '--type', '--type-not', '--max-count', '--context', '--replace'], 2),
  df: () => 0,
};

export const sharedInput = (name, execute) => {
  if (!Object.hasOwn(TAKEN, name)) return execute;
  return async (args, ctx) => {
    const result = await execute(args, ctx);
    const taken = TAKEN[name](args, ctx);
    return taken === null ? result : { ...result, internalStdinConsumed: taken };
  };
};

const STREAM_PATHS = { '/dev/stdin': 0, '/dev/fd/0': 0, '/proc/self/fd/0': 0, '/dev/stdout': 1, '/dev/fd/1': 1, '/proc/self/fd/1': 1, '/dev/stderr': 2, '/dev/fd/2': 2, '/proc/self/fd/2': 2 };
const NAMES_STREAM = /(?:^|=)(?:\/dev\/(?:stdin|stdout|stderr|fd\/[012])|\/proc\/self\/fd\/[012])$/;
export const isInputPath = (path) => Object.hasOwn(STREAM_PATHS, path) && STREAM_PATHS[path] === 0;
const STREAM_STAT = { isFile: false, isDirectory: false, isSymbolicLink: false, isCharacterDevice: false, isFIFO: true, mode: 0o10600, size: 0, mtime: new Date(0) };
const OWN_STREAMS = new Set(['bash', 'sh', 'node', 'tar', '__thebird_path']);

const streamFiles = (ctx, written) => {
  const at = (path) => (Object.hasOwn(STREAM_PATHS, path) ? STREAM_PATHS[path] : null);
  const bytes = () => stdinBytes(ctx.stdin ?? '');
  const write = (path, content, options) => {
    const encoding = typeof options === 'string' ? options : options?.encoding;
    const raw = encoding === 'binary' || encoding === 'latin1';
    written.push([at(path), typeof content !== 'string' ? asStdin(new Uint8Array(content)) : raw ? content : textBytes(content)]);
  };
  const own = {
    stat: async () => STREAM_STAT,
    lstat: async () => STREAM_STAT,
    exists: async () => true,
    realpath: async (path) => path,
    readFile: async (path) => (at(path) === 0 ? inputText(ctx.stdin) : ''),
    readFileBuffer: async (path) => (at(path) === 0 ? bytes() : new Uint8Array(0)),
    readFileBytes: async (path) => (at(path) === 0 ? bytes() : new Uint8Array(0)),
    writeFile: async (path, content, options) => write(path, content, options),
    appendFile: async (path, content, options) => write(path, content, options),
  };
  return new Proxy(ctx.fs, {
    get: (target, key) => {
      const member = Reflect.get(target, key, target);
      if (typeof member !== 'function') return member;
      if (!Object.hasOwn(own, key)) return member.bind(target);
      return (path, ...rest) => (at(path) === null ? member.call(target, path, ...rest) : own[key](path, ...rest));
    },
  });
};

export const streamPaths = (name, execute) => {
  if (OWN_STREAMS.has(name) || name.startsWith('__thebird_')) return execute;
  return async (args, ctx) => {
    if (!args.some((arg) => NAMES_STREAM.test(arg))) return execute(args, ctx);
    const written = [];
    const result = await execute(args, derived(ctx, { fs: streamFiles(ctx, written) }));
    if (!written.length) return result;
    const { internalOutputAccounting, ...rest } = result;
    const sent = (fd) => written.filter(([to]) => to === fd).map(([, text]) => text).join('');
    const stdout = result.stdoutKind === 'bytes' || result.stdoutEncoding === 'binary' ? result.stdout : textBytes(result.stdout ?? '');
    return { ...rest, stdout: sent(1) + stdout, stdoutKind: 'bytes', stderr: inputText(sent(2)) + (result.stderr ?? '') };
  };
};

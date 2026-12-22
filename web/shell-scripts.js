import { posix } from 'gm-lib';
import { shellQuote } from './shell-quote.js';
import { childInput } from './shell-stdin.js';
import { MISSING, look } from './shell-paths.js';
import { pathFrom } from './shims/fs.js';

export const PATH_COMMAND = '__thebird_path';

export const untraced = (text) => text.replace(/^__thebird_(?:state|status) \S*\n/gm, '').replace(/^\++ __thebird_(?:state|status|exit_env) \S*\n/gm, '').replace(/^\++ __thebird_merged=\S*\n/gm, '').replace(/^(\++ .*?)__thebird_merged=\S* /gm, '$1').replace(/^\++ __thebird_start .*\n/gm, '').replace(/^\++ .*$/gm, (line) => line.replaceAll('__thebird_path ', ''));

const literalSlash = (word) => word?.type === 'Word' && word.parts.some((part) => part.type === 'Literal' && part.value.includes('/'));

const pathWord = () => ({ type: 'Word', parts: [{ type: 'Literal', value: PATH_COMMAND }] });

const wordText = (word) => (word?.type === 'Word' && word.parts.length === 1 && word.parts[0].type === 'Literal' ? word.parts[0].value : null);

const afterOptions = (args, valued, { assignments = false, operands = 0 } = {}) => {
  let at = 0;
  while (at < args.length) {
    const text = wordText(args[at]);
    if (text === null) return at;
    if (text === '--') return at + 1;
    if (assignments && /^[A-Za-z_][A-Za-z0-9_]*=/.test(text)) at++;
    else if (text.startsWith('-') && text !== '-') at += valued.has(text) ? 2 : 1;
    else break;
  }
  return at + operands;
};

const LAUNCHERS = {
  exec: (args) => afterOptions(args, new Set(['-a'])),
  command: (args) => (args.some((arg) => ['-v', '-V'].includes(wordText(arg))) ? -1 : afterOptions(args, new Set())),
  env: (args) => afterOptions(args, new Set(['-u', '--unset', '-C', '--chdir', '-S', '--split-string']), { assignments: true }),
  timeout: (args) => afterOptions(args, new Set(['-s', '--signal', '-k', '--kill-after']), { operands: 1 }),
  xargs: (args) => afterOptions(args, new Set(['-n', '-I', '-i', '-d', '-P', '-L', '-l', '-s', '-E', '-e', '-a', '--max-args', '--max-procs', '--delimiter', '--arg-file', '--max-lines', '--max-chars'])),
};

const FIND_EXEC = new Set(['-exec', '-execdir', '-ok', '-okdir']);

const launched = (name, args) => {
  if (name === 'find') return args.flatMap((arg, at) => (FIND_EXEC.has(wordText(arg)) ? [at + 1] : []));
  const at = LAUNCHERS[name]?.(args) ?? -1;
  return at >= 0 ? [at] : [];
};

const rewrite = (node) => {
  if (Array.isArray(node)) {
    for (const item of node) rewrite(item);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  for (const value of Object.values(node)) rewrite(value);
  if (node.type !== 'SimpleCommand') return;
  if (literalSlash(node.name)) {
    node.args = [node.name, ...node.args];
    node.name = pathWord();
    return;
  }
  const targets = launched(wordText(node.name), node.args ?? []).filter((at) => literalSlash(node.args[at]));
  for (const at of targets.reverse()) node.args.splice(at, 0, pathWord());
};

export const scriptPaths = {
  name: 'thebird-script-paths',
  transform({ ast }) {
    rewrite(ast);
    return { ast };
  },
};

const STUBS = /^\/(?:usr\/)?bin\/[^/]+$/;
const MISSING_INTERPRETER = 'cannot execute: required file not found';
export const EXEC_FORMAT = 'cannot execute binary file: Exec format error';
const NESTED_INTERPRETERS = 4;
const HEAD_BYTES = 4096;

const refused = (file, reason, exitCode) => ({ stdout: '', stderr: `bash: ${file}: ${reason}\n`, exitCode });
const decoder = new TextDecoder();

export const isBinary = (bytes) => {
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return true;
  for (const byte of bytes.subarray(0, 80)) {
    if (byte === 10) return false;
    if (byte === 0) return true;
  }
  return false;
};

export const interpreterOf = (text) => {
  if (!text.startsWith('#!')) return null;
  const end = text.indexOf('\n');
  const [, path, argument] = /^[ \t]*([^ \t]*)[ \t]*(.*?)[ \t]*$/s.exec(text.slice(2, end === -1 ? undefined : end));
  return path ? { path, args: argument ? [argument] : [] } : null;
};

export const pathCommand = (commands) => {
  const commandAt = (path) => (STUBS.test(path) ? commands.get(posix.basename(path)) : undefined);
  const runWith = async ({ path, args }, file, rest, ctx, depth) => {
    const command = commandAt(pathFrom(ctx.cwd, path));
    if (command?.name === 'env' && args.length) {
      const direct = /^[\w.+-]+$/.test(args[0]) && !args[0].startsWith('-') ? commands.get(args[0]) : undefined;
      if (direct) return direct.execute([file, ...rest], ctx);
      const outcome = await command.execute([...args, file, ...rest], ctx);
      const stream = outcome.stderr ? 'stderr' : 'stdout';
      return outcome.unrun ? { ...outcome, [stream]: outcome[stream].replace(/^env: /gm, `${path}: `) } : outcome;
    }
    if (command) return command.execute([...args, file, ...rest], ctx);
    if (depth >= NESTED_INTERPRETERS) return refused(file, 'Too many levels of symbolic links', 126);
    const info = await ctx.fs.stat(pathFrom(ctx.cwd, path)).catch(() => null);
    if (!info) return refused(file, MISSING_INTERPRETER, 127);
    if (info.isDirectory || (info.mode & 0o111) === 0) return refused(file, `${path}: bad interpreter: Permission denied`, 126);
    return execute([path, ...args, file, ...rest], ctx, depth + 1);
  };
  const execute = async ([file, ...args], ctx, depth = 0) => {
    const path = pathFrom(ctx.cwd, file);
    if (commandAt(path)) return ctx.exec(['builtin', 'command', file, ...args].map(shellQuote).join(' '), { cwd: ctx.cwd, env: Object.fromEntries(ctx.env), ...childInput(ctx) });
    const { info, reason } = await look(ctx, file);
    if (!info) return refused(file, reason, reason === MISSING ? 127 : 126);
    if (info.isDirectory) return refused(file, 'Is a directory', 126);
    if ((info.mode & 0o111) === 0) return refused(file, 'Permission denied', 126);
    const head = (await ctx.fs.readFileBuffer(path)).subarray(0, HEAD_BYTES);
    if (isBinary(head)) return refused(file, EXEC_FORMAT, 126);
    const interpreter = interpreterOf(decoder.decode(head));
    return interpreter ? runWith(interpreter, file, args, ctx, depth) : commands.get('bash').execute([file, ...args], ctx);
  };
  return (args, ctx) => execute(args, ctx);
};

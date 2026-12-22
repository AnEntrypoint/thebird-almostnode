import { posix } from 'gm-lib';
import { shellQuote } from './node-child.js';

export const PATH_COMMAND = '__thebird_path';

export const untraced = (text) => text.replace(/^\++ __thebird_(?:state|status|exit_env) \S*\n/gm, '').replace(/^\++ __thebird_merged=\S*\n/gm, '').replace(/^(\++ .*?)__thebird_merged=\S* /gm, '$1').replace(/^\++ __thebird_bg .*\n/gm, '').replace(/^\++ .*$/gm, (line) => line.replaceAll('__thebird_path ', '').replace(/__thebird_(wait|kill|jobs) \S+/g, '$1'));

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

export const interpreterOf = (text) => {
  if (!text.startsWith('#!')) return null;
  const end = text.indexOf('\n');
  const words = text.slice(2, end === -1 ? undefined : end).trim().split(/\s+/).filter(Boolean);
  if (words.length > 0 && posix.basename(words[0]) === 'env') {
    words.shift();
    if (words[0] === '-S') words.shift();
  }
  return words.length === 0 ? null : { name: posix.basename(words[0]), flags: words.slice(1) };
};

const firstLine = async (ctx, path) => {
  const info = await ctx.fs.stat(path).catch(() => null);
  if (!info || info.isDirectory || (info.mode & 0o111) === 0) return null;
  return interpreterOf(String(await ctx.fs.readFile(path)).slice(0, 4096)) ?? { name: 'bash', flags: [] };
};

export const pathCommand = (commands) => async ([file, ...args], ctx) => {
  const interpreter = commands.has(posix.basename(file)) ? null : await firstLine(ctx, posix.resolve(ctx.cwd, file));
  const runner = interpreter && commands.get(interpreter.name);
  if (runner) return runner.execute([...interpreter.flags, file, ...args], ctx);
  return ctx.exec(['builtin', 'command', file, ...args].map(shellQuote).join(' '), { cwd: ctx.cwd, env: Object.fromEntries(ctx.env), stdin: ctx.stdin });
};

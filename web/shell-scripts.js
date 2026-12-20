import { posix } from 'gm-lib';
import { shellQuote } from './node-child.js';

export const PATH_COMMAND = '__thebird_path';

export const untraced = (text) => text.replace(/^(\++ )__thebird_path /gm, '$1').replace(/^\++ printf -v __thebird_status %s \S*\n/gm, '');

const literalSlash = (word) => word?.type === 'Word' && word.parts.some((part) => part.type === 'Literal' && part.value.includes('/'));

const rewrite = (node) => {
  if (Array.isArray(node)) {
    for (const item of node) rewrite(item);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  for (const value of Object.values(node)) rewrite(value);
  if (node.type === 'SimpleCommand' && literalSlash(node.name)) {
    node.args = [node.name, ...node.args];
    node.name = { type: 'Word', parts: [{ type: 'Literal', value: PATH_COMMAND }] };
  }
};

export const scriptPaths = {
  name: 'thebird-script-paths',
  transform({ ast }) {
    rewrite(ast);
    return { ast };
  },
};

const literalOf = (word) => (word?.type === 'Word' && word.parts.length === 1 && word.parts[0].type === 'Literal' ? word.parts[0].value : null);

const literalWord = (value) => ({ type: 'Word', parts: [{ type: 'Literal', value }] });

const OPTION_CLUSTER = /^[-+][A-Za-z]*o[A-Za-z]*$/;

const splitClusters = (args) => {
  const out = [];
  for (let at = 0; at < args.length; at++) {
    const text = literalOf(args[at]);
    if (text === null || text === '--' || !/^[-+]/.test(text)) return [...out, ...args.slice(at)];
    if (!OPTION_CLUSTER.test(text) || text.length === 2) {
      out.push(args[at]);
      continue;
    }
    const [sign, letters] = [text[0], text.slice(1)];
    const short = letters.replaceAll('o', '');
    if (short) out.push(literalWord(`${sign}${short}`));
    for (let count = letters.length - short.length; count > 0; count--) {
      out.push(literalWord(`${sign}o`));
      if (at + 1 < args.length) out.push(args[++at]);
    }
  }
  return out;
};

const rewriteSet = (node) => {
  if (Array.isArray(node)) {
    for (const item of node) rewriteSet(item);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  for (const value of Object.values(node)) rewriteSet(value);
  if (node.type === 'SimpleCommand' && literalOf(node.name) === 'set') node.args = splitClusters(node.args);
};

export const setClusters = {
  name: 'thebird-set-clusters',
  transform({ ast }) {
    rewriteSet(ast);
    return { ast };
  },
};

const STATUS = '__thebird_status';

const statement = (command) => ({ type: 'Statement', pipelines: [{ type: 'Pipeline', commands: [command], negated: false, timed: false, timePosix: false }], operators: [], background: false });

const keepStatus = () => statement({
  type: 'SimpleCommand',
  name: literalWord('printf'),
  args: [literalWord('-v'), literalWord(STATUS), literalWord('%s'), { type: 'Word', parts: [{ type: 'DoubleQuoted', parts: [{ type: 'ParameterExpansion', parameter: '?', operation: null }] }] }],
  assignments: [],
  redirections: [],
});

const readStatus = (node) => {
  if (Array.isArray(node)) {
    for (const item of node) readStatus(item);
    return;
  }
  if (node === null || typeof node !== 'object' || node.type === 'CommandSubstitution' || node.type === 'ProcessSubstitution') return;
  if (node.type === 'ParameterExpansion' && node.parameter === '?') node.parameter = STATUS;
  if (node.type === 'ArithSpecialVar' && node.name === '?') Object.assign(node, { type: 'ArithVariable', name: STATUS, hasDollarPrefix: true });
  for (const value of Object.values(node)) readStatus(value);
};

const rewriteStatus = (node) => {
  if (Array.isArray(node)) {
    for (const item of node) rewriteStatus(item);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  for (const value of Object.values(node)) rewriteStatus(value);
  const [command] = node.type === 'Pipeline' && node.commands?.length === 1 ? node.commands : [];
  if (command?.type !== 'SimpleCommand' || command.name !== null) return;
  readStatus(command);
  node.commands = [{ type: 'Group', body: [keepStatus(), statement(command)], redirections: [] }];
};

export const assignmentStatus = {
  name: 'thebird-assignment-status',
  transform({ ast }) {
    rewriteStatus(ast);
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
  return ctx.exec(['command', file, ...args].map(shellQuote).join(' '), { cwd: ctx.cwd, env: Object.fromEntries(ctx.env), stdin: ctx.stdin });
};

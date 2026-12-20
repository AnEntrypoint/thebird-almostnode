import { posix } from 'gm-lib';
import { shellQuote } from './node-child.js';

export const PATH_COMMAND = '__thebird_path';

export const untraced = (text) => text.replace(/^(\++ )__thebird_path /gm, '$1');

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

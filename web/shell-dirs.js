import { posix } from 'gm-lib';
import { gnuQuote } from './shell-errors.js';
import { adjustMode, compileMode } from './shell-mode.js';
import { failed, parseOptions } from './shell-options.js';
import { hintFor, reasonOf, reporter } from './shell-report.js';
import { umaskSync } from './shims/fs.js';
import { look } from './shell-paths.js';

const folderOf = (ctx, name) => posix.dirname(ctx.fs.resolvePath(ctx.cwd, name));

const kindOf = (ctx, path) => ctx.fs.stat(path).then((info) => (info.isDirectory ? 'directory' : 'file'), () => null);

export const mkdirCommand = async (args, ctx) => {
  const parsed = parseOptions('mkdir', args, { short: 'm:pvZ', long: { mode: 'm:', parents: 'p', verbose: 'v', context: 'Z::' }, usage: 'mkdir [OPTION]... DIRECTORY...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { operands, has, get } = parsed;
  if (!operands.length) return failed(`mkdir: missing operand\n${hintFor('mkdir')}\n`);
  const changes = has('m') ? compileMode(get('m')) : null;
  const mode = changes ? adjustMode(0o777, true, umaskSync(), changes) : null;
  if (has('m') && !changes) return failed(`mkdir: invalid mode ${gnuQuote(get('m'))}\n`);
  const report = reporter('mkdir', ctx);
  const made = async (name) => {
    await ctx.fs.mkdir(ctx.fs.resolvePath(ctx.cwd, name));
    if (has('v')) report.out(`mkdir: created directory ${gnuQuote(name)}\n`);
  };
  for (const name of operands) {
    const refuse = (shown, reason) => report.error(`cannot create directory ${gnuQuote(shown)}: ${reason}`);
    if (name === '') {
      refuse(name, 'No such file or directory');
      continue;
    }
    const steps = has('p') ? [...name.matchAll(/[^/]+/g)].map((part) => name.slice(0, part.index + part[0].length)) : [name];
    for (const [at, step] of steps.entries()) {
      const last = at === steps.length - 1;
      const kind = has('p') ? await kindOf(ctx, ctx.fs.resolvePath(ctx.cwd, step)) : null;
      if (kind === 'directory') continue;
      if (kind === 'file') {
        refuse(step, last ? 'File exists' : 'Not a directory');
        break;
      }
      try {
        await made(step);
        if (last && mode !== null) await ctx.fs.chmod(ctx.fs.resolvePath(ctx.cwd, step), mode);
      } catch (error) {
        refuse(step, (await kindOf(ctx, folderOf(ctx, step))) === 'file' ? 'Not a directory' : reasonOf(error));
        break;
      }
    }
  }
  return report.done({ internalStdinConsumed: 0 });
};

export const rmdirCommand = async (args, ctx) => {
  const parsed = parseOptions('rmdir', args, { short: 'pv', long: { 'ignore-fail-on-non-empty': 'ignore', parents: 'p', verbose: 'v' }, usage: 'rmdir [OPTION]... DIRECTORY...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { operands, has } = parsed;
  if (!operands.length) return failed(`rmdir: missing operand\n${hintFor('rmdir')}\n`);
  const report = reporter('rmdir', ctx);
  const remove = async (name) => {
    if (has('v')) report.out(`rmdir: removing directory, ${gnuQuote(name)}\n`);
    if (name === '') return 'No such file or directory';
    const path = ctx.fs.resolvePath(ctx.cwd, name);
    const { info, reason } = await look(ctx, name, { follow: false });
    if (!info) return reason;
    if (!info.isDirectory) return 'Not a directory';
    if ((await ctx.fs.readdir(path)).length) return 'Directory not empty';
    try {
      await ctx.fs.rm(path, { recursive: true });
      return null;
    } catch (error) {
      return reasonOf(error);
    }
  };
  for (const name of operands) {
    const parents = [];
    if (has('p')) for (let rest = name.replace(/\/+$/, ''); rest.includes('/');) {
      rest = rest.slice(0, rest.lastIndexOf('/')).replace(/\/+$/, '');
      if (rest) parents.push(rest);
    }
    for (const [at, step] of [name, ...parents].entries()) {
      const reason = await remove(step);
      if (reason === null) continue;
      if (reason !== 'Directory not empty' || !has('ignore')) report.error(`failed to remove ${at ? 'directory ' : ''}${gnuQuote(step)}: ${reason}`);
      break;
    }
  }
  return report.done({ internalStdinConsumed: 0 });
};

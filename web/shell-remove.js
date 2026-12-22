import { gnuQuote } from './shell-errors.js';
import { chosenFrom } from './shell-backup.js';
import { failed, parseOptions } from './shell-options.js';
import { beneath, childrenOf, lastPart, look, reasonOf } from './shell-paths.js';
import { asker, hintFor, reporter } from './shell-report.js';

const MANY = 3;

const describedKind = (info) => (info.isSymbolicLink ? 'symbolic link' : info.isDirectory ? 'directory' : info.isCharacterDevice ? 'character special file' : info.size === 0 ? 'regular empty file' : 'regular file');

export const rmCommand = async (args, ctx) => {
  if (args.some((arg) => arg.length > 2 && '--no-preserve-root'.startsWith(arg) && arg !== '--no-preserve-root')) return failed('rm: you may not abbreviate the --no-preserve-root option\n');
  const parsed = parseOptions('rm', args, { short: 'dfiIrRv', long: { dir: 'd', force: 'f', interactive: 'when::', 'one-file-system': 'one-file-system', 'no-preserve-root': 'no-preserve-root', 'preserve-root': 'preserve-root::', recursive: 'r', verbose: 'v' }, usage: 'rm [OPTION]... [FILE]...' });
  if (parsed.help) return parsed.help;
  if (parsed.failure) {
    for (const arg of args) if (/^-./.test(arg) && (await look(ctx, arg, { follow: false })).info) return failed(parsed.failure.stderr.replace(/^Try /m, `Try 'rm ${gnuQuote(`./${arg}`).slice(1, -1)}' to remove the file ${gnuQuote(arg)}.\nTry `));
    return parsed.failure;
  }
  const { flags, operands, has } = parsed;
  let [force, asks] = [false, 'never'];
  for (const [flag, value] of flags) {
    if (flag === 'f') [force, asks] = [true, 'never'];
    else if (flag === 'i') [force, asks] = [false, 'always'];
    else if (flag === 'I') [force, asks] = [false, 'once'];
    else if (flag === 'when') {
      const { chosen, failure } = value === null ? { chosen: 'always' } : chosenFrom('rm', value, '--interactive', [['never', 'no', 'none'], ['once'], ['always', 'yes']]);
      if (failure) return failure;
      asks = chosen;
    }
  }
  if (!operands.length) return force ? { stdout: '', stderr: '', exitCode: 0, internalStdinConsumed: 0 } : failed(`rm: missing operand\n${hintFor('rm')}\n`);
  const recursive = has('r') || has('R');
  const report = reporter('rm', ctx);
  const ask = asker('rm', ctx, report);
  if (asks === 'once' && (recursive || operands.length > MANY) && !ask(`remove ${operands.length} argument${operands.length === 1 ? '' : 's'}${recursive ? ' recursively' : ''}? `)) return report.done();
  const always = asks === 'always';
  const refuse = (name, reason) => {
    report.error(`cannot remove ${gnuQuote(name)}: ${reason}`);
    return 'stuck';
  };
  const drop = async (name, path, info) => {
    try {
      await ctx.fs.rm(path, { recursive: info.isDirectory });
    } catch (error) {
      return refuse(name, reasonOf(error) === 'No such file or directory' ? 'Permission denied' : reasonOf(error));
    }
    if (has('v')) report.out(`removed ${info.isDirectory ? 'directory ' : ''}${gnuQuote(name)}\n`);
    return 'gone';
  };
  const remove = async (name, path, info) => {
    if (!info.isDirectory) return always && !ask(`remove ${describedKind(info)} ${gnuQuote(name)}? `) ? 'kept' : drop(name, path, info);
    if (!recursive && !has('d')) return refuse(name, 'Is a directory');
    const children = await childrenOf(ctx, path);
    if (children.length && !recursive) return refuse(name, 'Directory not empty');
    if (children.length) {
      if (always && !ask(`descend into directory ${gnuQuote(name)}? `)) return 'stuck';
      if (always || has('v')) {
        const left = new Set();
        for (const child of children) {
          const inner = beneath(path, child);
          const own = await ctx.fs.lstat(inner).catch(() => null);
          if (own) left.add(await remove(beneath(name, child), inner, own));
        }
        if (left.has('stuck')) return 'stuck';
        if (left.has('kept')) return ask(`remove directory ${gnuQuote(name)}? `) ? refuse(name, 'Directory not empty') : 'kept';
      }
    }
    return always && !ask(`remove directory ${gnuQuote(name)}? `) ? 'kept' : drop(name, path, info);
  };
  for (const name of operands) {
    if (recursive && /^\/+$/.test(name)) {
      report.error(has('no-preserve-root') ? "cannot remove '/': Permission denied" : "it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe");
      continue;
    }
    if (['.', '..'].includes(lastPart(name)) && recursive) {
      report.error(`refusing to remove '.' or '..' directory: skipping ${gnuQuote(name)}`);
      continue;
    }
    const { path, info, reason } = await look(ctx, name, { follow: false });
    const linked = /.\/$/.test(name) && (await ctx.fs.lstat(path).catch(() => null))?.isSymbolicLink;
    if (linked && (recursive || info)) refuse(name, recursive ? 'Not a directory' : 'Is a directory');
    else if (info) await remove(name, path, info); else if (!force || !/^No such|^Not a dir/.test(reason) || (reason === 'Not a directory' && /\/$/.test(name))) refuse(name, reason);
  }
  return report.done(always || asks === 'once' ? {} : { internalStdinConsumed: 0 });
};

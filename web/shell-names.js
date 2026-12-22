import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';

const hint = (name) => `Try '${name} --help' for more information.\n`;
const trimmed = (path) => path.replace(/(?!^)\/+$/, '');
const baseOf = (path) => (/^\/+$/.test(path) ? '/' : trimmed(path).slice(trimmed(path).lastIndexOf('/') + 1));
const dirOf = (path) => {
  if (/^\/+$/.test(path)) return '/';
  const whole = trimmed(path);
  const slash = whole.lastIndexOf('/');
  if (slash === -1) return '.';
  return trimmed(whole.slice(0, slash + 1)).replace(/^\/+$/, '/');
};
const listed = (names, ending) => ({ stdout: names.map((name) => name + ending).join(''), stderr: '', exitCode: 0, internalStdinConsumed: 0 });

export const basenameCommand = async (args) => {
  const parsed = parseOptions('basename', args, { short: 'as:z', long: { multiple: 'a', suffix: 's:', zero: 'z' }, stop: true, usage: 'basename NAME [SUFFIX]\n  or:  basename OPTION... NAME...' });
  if (parsed.help) return parsed.help;
  if (parsed.failure) return parsed.failure;
  const { operands, has, get } = parsed;
  const several = has('a') || has('s');
  if (!operands.length) return failed(`basename: missing operand\n${hint('basename')}`);
  if (!several && operands.length > 2) return failed(`basename: extra operand ${gnuQuote(operands[2])}\n${hint('basename')}`);
  const suffix = has('s') ? get('s') : several ? '' : operands[1] ?? '';
  const names = several ? operands : operands.slice(0, 1);
  return listed(names.map((name) => {
    const base = baseOf(name);
    return suffix && base !== suffix && base.endsWith(suffix) ? base.slice(0, -suffix.length) : base;
  }), has('z') ? '\0' : '\n');
};

export const dirnameCommand = async (args) => {
  const parsed = parseOptions('dirname', args, { short: 'z', long: { zero: 'z' }, usage: 'dirname [OPTION] NAME...' });
  if (parsed.help) return parsed.help;
  if (parsed.failure) return parsed.failure;
  if (!parsed.operands.length) return failed(`dirname: missing operand\n${hint('dirname')}`);
  return listed(parsed.operands.map(dirOf), parsed.has('z') ? '\0' : '\n');
};

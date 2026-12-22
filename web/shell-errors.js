import { look, MISSING } from './shell-paths.js';
import { quoteWith } from './shell-quote.js';

const RAW_MISSING = /^(\S+): (?:ENOENT: no such file or directory, (?:open|scandir|stat|lstat) '([^']*)'|(\/[^:]*): No such file or directory)$/gm;

export const gnuQuote = (text) => quoteWith('shell-escape-always', String(text));

export const quotef = (text) => quoteWith('shell-escape', String(text), ':');

const hint = (name) => `Try '${name} --help' for more information.\n`;

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const operandsOf = (args) => {
  const dashes = args.indexOf('--');
  return [...(dashes === -1 ? args : args.slice(0, dashes)).filter((arg) => !arg.startsWith('-') || arg === '-'), ...(dashes === -1 ? [] : args.slice(dashes + 1))];
};

const shownName = (ctx, args, absolute) => operandsOf(args).find((arg) => ctx.fs.resolvePath(ctx.cwd, arg) === absolute) ?? absolute;

const rewrite = (pattern, replace) => async (result, args, ctx) => {
  const lines = [];
  for (const line of result.stderr.split('\n')) {
    const match = pattern.exec(line);
    lines.push(match ? await replace(match, args, ctx) : line);
  }
  return { ...result, stderr: lines.join('\n') };
};

const RULES = {
  file: async (result, args, ctx) => {
    let stdout = '';
    for (const line of result.stdout.split(/(?<=\n)/)) {
      const [, path] = /^(.+): cannot open \(No such file or directory\)\n?$/.exec(line) ?? [];
      stdout += path === undefined ? line : `${path}: cannot open \`${path}' (${(await look(ctx, path)).reason ?? MISSING})\n`;
    }
    return stdout === result.stdout ? result : { ...result, stdout, exitCode: 0 };
  },
  column: rewrite(/^column: (.+): No such file or directory$/, ([, path]) => `column: cannot open ${path}: ${MISSING}`),
  expr: async (result, args) => {
    if (result.stderr === 'expr: missing operand\n') return { ...result, stderr: `expr: missing operand\n${hint('expr')}` };
    if (result.stderr !== 'expr: syntax error\n') return result;
    const last = args.at(-1);
    if (args.length >= 2 && /^(?:[-+*/%<>=!&|:]|[<>!=]=|==)$/.test(last)) return { ...result, stderr: `expr: syntax error: missing argument after ${gnuQuote(last)}\n` };
    if (args.length === 2 || (args.length > 2 && !/^(?:[-+*/%<>=!&|:]|[<>!=]=|==)$/.test(args.at(-2)))) return { ...result, stderr: `expr: syntax error: unexpected argument ${gnuQuote(last)}\n` };
    return result;
  },
};

const rawMissing = (result, args, ctx) => ({ ...result, stderr: result.stderr.replace(RAW_MISSING, (line, name, quoted, bare) => `${name}: ${shownName(ctx, args, quoted ?? bare)}: ${MISSING}`) });

export const gnuMessages = (name, execute) => {
  const rule = RULES[name];
  return async (args, ctx) => {
    const result = await execute(args, ctx).catch((error) => {
      const match = /^ENOENT: no such file or directory, (?:open|scandir|stat|lstat) '([^']*)'$/.exec(error?.message ?? '');
      if (!match) throw error;
      return { stdout: '', stderr: `${name}: ${match[1]}: ${MISSING}\n`, exitCode: 1 };
    });
    if (!result || typeof result.stderr !== 'string' || (result.stderr === '' && name !== 'file')) return result;
    const plain = rawMissing(result, args, ctx);
    return rule ? rule(plain, args, ctx) : plain;
  };
};

const ABORTED = /^\S+: (?:line \d+: )?(?:\S+: )?execution aborted\n/gm;
export const withoutAborted = (text) => text.replace(ABORTED, '');

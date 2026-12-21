import { MERGED_VARIABLE } from './shell-order.js';

const MISSING = 'No such file or directory';
const RAW_MISSING = /^(\S+): (?:ENOENT: no such file or directory, (?:open|scandir|stat|lstat) '([^']*)'|(\/[^:]*): No such file or directory)$/gm;
const WC_FLAGS = { l: 'lines', w: 'words', c: 'bytes', m: 'chars', L: 'max-line-length' };
const WC_LONG = new Set(['--lines', '--words', '--bytes', '--chars', '--max-line-length']);

export const gnuQuote = (text) => (text.includes("'") && !/[\\"$`]/.test(text) ? `"${text}"` : `'${text.replaceAll("'", "'\\''")}'`);

const hint = (name) => `Try '${name} --help' for more information.\n`;

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const operandsOf = (args) => {
  const dashes = args.indexOf('--');
  return [...(dashes === -1 ? args : args.slice(0, dashes)).filter((arg) => !arg.startsWith('-') || arg === '-'), ...(dashes === -1 ? [] : args.slice(dashes + 1))];
};

const kindOf = async (ctx, operand) => {
  if (operand === '-') return 'stream';
  const info = await ctx.fs.stat(ctx.fs.resolvePath(ctx.cwd, operand)).catch(() => null);
  if (!info) return 'missing';
  return info.isDirectory ? 'directory' : info.isFile ? 'file' : 'stream';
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

const missingAs = (name, form) => rewrite(new RegExp(`^${escape(name)}: (.+): ${MISSING}$`), async ([line, path], args, ctx) => ((await kindOf(ctx, path)) === 'directory' ? form.directory?.(path) ?? `${name}: ${path}: Is a directory` : form.missing(path)) ?? line);

const withStatus = (status, test) => async (result) => (result.exitCode !== 0 && test(result.stderr) ? { ...result, exitCode: status } : result);

const chain = (...steps) => async (result, args, ctx) => {
  let current = result;
  for (const step of steps) current = await step(current, args, ctx);
  return current;
};

const withHint = (name) => async (result) => (result.stderr.includes(hint(name)) ? result : { ...result, stderr: result.stderr.replace(/^(\S+: (?:missing operand|option requires an argument -- '.'|invalid time interval '.*'))$/m, `$1\n${hint(name).trimEnd()}`) });

const RULES = {
  head: missingAs('head', { missing: (path) => `head: cannot open ${gnuQuote(path)} for reading: ${MISSING}`, directory: (path) => `head: error reading ${gnuQuote(path)}: Is a directory` }),
  tail: missingAs('tail', { missing: (path) => `tail: cannot open ${gnuQuote(path)} for reading: ${MISSING}`, directory: (path) => `tail: error reading ${gnuQuote(path)}: Is a directory` }),
  split: missingAs('split', { missing: (path) => `split: cannot open ${gnuQuote(path)} for reading: ${MISSING}` }),
  tac: missingAs('tac', { missing: (path) => `tac: failed to open ${gnuQuote(path)} for reading: ${MISSING}`, directory: (path) => `tac: ${gnuQuote(path)}: read error: Is a directory` }),
  cat: missingAs('cat', { missing: () => null }),
  sort: chain(missingAs('sort', { missing: (path) => `sort: cannot read: ${path}: ${MISSING}`, directory: (path) => `sort: read failed: ${path}: Is a directory` }), withStatus(2, (text) => /^sort: (cannot read|read failed): /m.test(text))),
  find: rewrite(new RegExp(`^find: ([^'].*): ${MISSING}$`), ([, path]) => `find: ${gnuQuote(path)}: ${MISSING}`),
  stat: rewrite(/^stat: cannot stat '(.*)': (.*)$/, ([, path, reason]) => `stat: cannot statx '${path}': ${reason}`),
  sed: chain(rewrite(new RegExp(`^sed: (?!can't read |couldn't )(.+): ${MISSING}$`), ([, path]) => `sed: can't read ${path}: ${MISSING}`), withStatus(2, (text) => /^sed: can't read /m.test(text))),
  strings: rewrite(new RegExp(`^strings: (.+): ${MISSING}$`), ([, path]) => `strings: ${gnuQuote(path)}: No such file`),
  jq: rewrite(new RegExp(`^jq: (?!error)(.+): ${MISSING}$`), ([, path]) => `jq: error: Could not open file ${path}: ${MISSING}`),
  file: async (result) => {
    const fixed = result.stdout.replace(/^(.+): cannot open \(No such file or directory\)$/gm, (line, path) => `${path}: cannot open \`${path}' (${MISSING})`);
    return fixed === result.stdout ? result : { ...result, stdout: fixed, exitCode: 0 };
  },
  awk: chain(rewrite(new RegExp(`^awk: (?!cannot open )(.+): ${MISSING}$`), ([, path]) => `awk: cannot open "${path}" (${MISSING})`), withStatus(2, (text) => /^awk: cannot open "/m.test(text))),
  rev: rewrite(/^rev: (.+): No such file or directory$/, ([, path]) => `rev: cannot open ${path}: ${MISSING}`),
  column: rewrite(/^column: (.+): No such file or directory$/, ([, path]) => `column: cannot open ${path}: ${MISSING}`),
  basename: withHint('basename'),
  dirname: withHint('dirname'),
  seq: withHint('seq'),
  expr: async (result, args) => {
    if (result.stderr === 'expr: missing operand\n') return { ...result, stderr: `expr: missing operand\n${hint('expr')}` };
    if (result.stderr !== 'expr: syntax error\n') return result;
    const last = args.at(-1);
    if (args.length >= 2 && /^(?:[-+*/%<>=!&|:]|[<>!=]=|==)$/.test(last)) return { ...result, stderr: `expr: syntax error: missing argument after ${gnuQuote(last)}\n` };
    if (args.length === 2 || (args.length > 2 && !/^(?:[-+*/%<>=!&|:]|[<>!=]=|==)$/.test(args.at(-2)))) return { ...result, stderr: `expr: syntax error: unexpected argument ${gnuQuote(last)}\n` };
    return result;
  },
  env: async (result, args) => {
    const match = /^bash: (.+): command not found\n$/.exec(result.stderr);
    return match && result.exitCode === 127 && args.includes(match[1]) ? { ...result, stderr: `env: ${gnuQuote(match[1])}: ${MISSING}\n` } : result;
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

const wcColumns = (args) => {
  const dashes = args.indexOf('--');
  const flags = (dashes === -1 ? args : args.slice(0, dashes)).filter((arg) => arg.startsWith('-') && arg !== '-');
  if (flags.some((arg) => arg.startsWith('--') && !WC_LONG.has(arg))) return null;
  const picked = new Set();
  for (const flag of flags) {
    if (flag.startsWith('--')) picked.add(flag);
    else for (const letter of flag.slice(1)) {
      if (!Object.hasOwn(WC_FLAGS, letter)) return null;
      picked.add(letter);
    }
  }
  return picked.size || 3;
};

const wcWidth = async (ctx, operands, columns) => {
  const files = operands.length ? operands : ['-'];
  if (columns === 1 && files.length === 1) return 1;
  let minimum = 1;
  let total = 0;
  for (const [at, operand] of files.entries()) {
    if (operand === '-') {
      minimum = 7;
      continue;
    }
    const info = await ctx.fs.stat(ctx.fs.resolvePath(ctx.cwd, operand)).catch(() => null);
    if (!info) {
      if (at === 0) return 1;
      continue;
    }
    if (info.isFile) total += info.size ?? 0;
    else minimum = 7;
  }
  return Math.max(String(total).length, minimum);
};

export const wcLayout = (name, execute) => {
  if (name !== 'wc') return execute;
  return async (args, ctx) => {
    const result = await execute(args, ctx);
    const columns = wcColumns(args);
    if (!result || columns === null || typeof result.stdout !== 'string') return result;
    const operands = operandsOf(args);
    const width = await wcWidth(ctx, operands, columns);
    const row = new RegExp(`^ *(\\d+(?: +\\d+){${columns - 1}})(?: (.*))?$`);
    const rows = result.stdout.split('\n').map((line) => {
      const match = row.exec(line);
      if (!match) return line;
      const counts = match[1].trim().split(/ +/).map((count) => count.padStart(width)).join(' ');
      return match[2] === undefined ? counts : `${counts} ${match[2]}`;
    });
    const errors = new Map();
    for (const line of result.stderr.split('\n')) {
      const missing = new RegExp(`^wc: (.+): ${MISSING}$`).exec(line);
      if (missing && (await kindOf(ctx, missing[1])) === 'directory') errors.set(missing[1], `wc: ${missing[1]}: Is a directory\n${['0', '0', '0'].slice(0, columns).map((count) => count.padStart(width)).join(' ')} ${missing[1]}`);
      else if (missing) errors.set(missing[1], line);
    }
    if (errors.size === 0) return { ...result, stdout: rows.join('\n') };
    const stdout = [];
    let stderr = '';
    let at = 0;
    const merged = ctx.env.get(MERGED_VARIABLE) === '1';
    for (const operand of operands.length ? operands : ['-']) {
      if (errors.has(operand)) {
        const [message, ...zeros] = errors.get(operand).split('\n');
        if (merged) stdout.push(message);
        else stderr += `${message}\n`;
        stdout.push(...zeros);
      } else stdout.push(rows[at++]);
    }
    stdout.push(...rows.slice(at));
    return { ...result, stdout: stdout.join('\n'), stderr };
  };
};

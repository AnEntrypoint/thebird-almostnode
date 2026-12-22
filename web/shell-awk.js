import { compileAwk } from './awk-compile.js';
import { awkString, AwkSyntax, parseAwk } from './awk-parse.js';
import { AwkRegexError } from './awk-regex.js';
import { AwkStop, createRuntime, lookNumeric } from './awk-runtime.js';
import { decodeBytes } from './byte-text.js';
import { fileBytes, stdinBytes, textResult } from './shell-bytes.js';
import { failed } from './shell-options.js';

const VERSION = 'awk 1.3.4 (in-page, with the GNU string, time and bit functions)\n';
const USAGE = `Usage: awk [Options] [Program] [file ...]

Program:
    The -f option value is the name of a file containing program text.
    If no -f option is given, a "--" ends option processing; the following
    parameters are the program text.

Options:
    -f program-file  Program  text is read from file instead of from the
                     command-line.  Multiple -f options are accepted.
    -F value         sets the field separator, FS, to value.
    -v var=value     assigns value to program variable var.
    -i inplace       writes what is printed back to each input file.
    --               unambiguous end of options.
`;
const YIELD_EVERY = 20000;
const LONG = { file: 'f', 'field-separator': 'F', assign: 'v', source: 'e', exec: 'E', include: 'i' };
const IGNORED = new Set(['posix', 'traditional', 'compat', 're-interval', 'sandbox', 'non-decimal-data', 'lint', 'gnu', 'characters-as-bytes', 'use-lc-numeric', 'optimize', 'no-optimize', 'bignum', 'interactive']);

class Usage extends Error {}

const optionsOf = (args) => {
  const flags = [];
  let at = 0;
  const need = (name, inline) => {
    if (inline !== undefined && inline !== '') return inline;
    if (at + 1 >= args.length) throw new Usage(`awk: option ${name} lacks argument\n`);
    return args[++at];
  };
  for (; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      at++;
      break;
    }
    if (!arg.startsWith('-') || arg === '-') break;
    const [, long, inline] = /^--([a-z-]+)(?:=([^]*))?$/.exec(arg) ?? /^-W ?([a-z-]+)(?:=([^]*))?$/.exec(arg) ?? [];
    if (long === 'version' || arg === '-V') return { shown: VERSION };
    if (long === 'help' || long === 'usage' || arg === '-h') return { shown: USAGE };
    if (long && Object.hasOwn(LONG, long)) flags.push([LONG[long], need(`--${long}`, inline)]);
    else if (arg === '-W') args[at + 1] = `--${need('-W')}`;
    else if (long && IGNORED.has(long)) continue;
    else if ('fFveiE'.includes(arg[1])) flags.push([arg[1], need(arg.slice(0, 2), arg.slice(2))]);
    else if (/^-[bcCgnNOPrsSt]$/.test(arg)) continue;
    else throw new Usage(`awk: not an option: ${arg}\n`);
    if (flags.at(-1)?.[0] === 'E') {
      at++;
      break;
    }
  }
  return { flags, operands: args.slice(at) };
};

export const awkCommand = async (given, ctx) => {
  let parsed;
  try {
    parsed = optionsOf([...given]);
  } catch (error) {
    if (!(error instanceof Usage)) throw error;
    return failed(error.message, 2);
  }
  if (parsed.shown) return { stdout: parsed.shown, stderr: '', exitCode: 0, internalStdinConsumed: 0 };
  const { flags, operands } = parsed;
  const texts = [];
  let programTaken = false;
  for (const [flag, value] of flags) {
    if (flag === 'e') texts.push(value);
    if (flag === 'v' && !/^[A-Za-z_]\w*=/.test(value)) return failed(`awk: improper assignment: -v ${value}\n`, 2);
    if (flag !== 'f' && flag !== 'E') continue;
    if (value === '-' || value === '/dev/stdin') {
      programTaken = true;
      texts.push(decodeBytes(stdinBytes(ctx.stdin ?? '')));
      continue;
    }
    const { bytes, error } = await fileBytes(value, ctx);
    if (error) return failed(`awk: cannot open "${value}" (${error})\n`, 2);
    texts.push(decodeBytes(bytes));
  }
  if (!texts.length) {
    if (!operands.length) return failed(USAGE, 2);
    texts.push(operands.shift());
  }
  const source = texts.join('\n');
  const inPlace = flags.some(([flag, value]) => flag === 'i' && /^inplace(\.awk)?$/.test(value));
  const R = createRuntime(ctx, { inPlace });
  if (programTaken) R.takeInput();

  let status = 0;
  try {
    const program = parseAwk(source);
    for (const [flag, value] of flags) {
      if (flag === 'F') R.assign('FS', awkString(value));
      if (flag === 'v' && value.startsWith('IGNORECASE=')) R.IGNORECASE = lookNumeric(value.slice(11));
    }
    const compiled = compileAwk(program, source.split('\n').length);
    const made = compiled.start(R);
    R.vars = made.vars;
    for (const [flag, value] of flags) if (flag === 'v') R.bind(value.slice(0, value.indexOf('=')), lookNumeric(awkString(value.slice(value.indexOf('=') + 1))));
    ['awk', ...operands].forEach((arg, at) => R.ARGV.set(String(at), at ? lookNumeric(arg) : arg));
    R.ARGC = operands.length + 1;
    for (const [name, value] of Object.entries(ctx.exportedEnv ?? {})) if (!name.startsWith('__thebird_')) R.ENVIRON.set(name, lookNumeric(value));
    if (program.beginFile.length) R.started = made.beginFile;
    if (program.endFile.length) R.ended = made.endFile;

    const guarded = async (run) => {
      try {
        await run();
        return false;
      } catch (error) {
        if (error instanceof AwkStop && error.message === 'exit') return true;
        throw error;
      }
    };
    const reading = async () => {
      let steps = 0;
      while (await R.nextRecord()) {
        if (++steps % YIELD_EVERY === 0) await R.rest();
        let outcome;
        try {
          outcome = made.record();
          if (outcome !== undefined && typeof outcome !== 'number') outcome = await outcome;
        } catch (error) {
          if (error === R.NEXTFILE) outcome = 2;
          else if (error !== R.NEXT) throw error;
        }
        if (outcome === 2) R.skipFile();
      }
    };
    let stopped = await guarded(made.begin);
    if (!stopped && (program.rules.length || program.end.length || program.beginFile.length || program.endFile.length)) stopped = await guarded(reading);
    if (program.end.length) await guarded(made.end);
    ({ status } = R);
    await R.finish();
  } catch (error) {
    if (error instanceof RangeError) R.complain('awk: function calls nested too deeply\n');
    else if (error instanceof AwkRegexError) R.complain(`awk: line 1: ${error.message}\n`);
    else if (error instanceof AwkSyntax || error instanceof AwkStop) R.complain(error.message);
    else throw error;
    status = error.status ?? 2;
    await R.finish();
  }
  const { stdout, stderr, stdinUsed } = R.results();
  return textResult(stdout, { stderr, exitCode: status, ...(stdinUsed ? {} : { internalStdinConsumed: 0 }) });
};

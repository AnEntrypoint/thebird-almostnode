import { shellQuote } from './node-child.js';

const HELP = `Usage: nohup COMMAND [ARG]...
  or:  nohup OPTION
Run COMMAND, ignoring hangup signals.

      --help     display this help and exit
      --version  output version information and exit

Output is not redirected: the in-page shell's standard output and error are never a terminal.
`;

const TRY = "Try 'nohup --help' for more information.\n";

export const nohupCommand = async (args, ctx) => {
  const words = args[0] === '--' ? args.slice(1) : args;
  if (args[0] === '--help') return { stdout: HELP, exitCode: 0 };
  if (words.length === 0) return { stderr: `nohup: missing operand\n${TRY}`, exitCode: 125 };
  if (args[0] !== '--' && args[0].startsWith('-') && args[0] !== '--version') return { stderr: `nohup: unrecognized option '${args[0]}'\n${TRY}`, exitCode: 125 };
  const run = await ctx.exec(words.map(shellQuote).join(' '), { cwd: ctx.cwd, env: Object.fromEntries(ctx.env), stdin: ctx.stdin });
  if (run.exitCode === 127 && /command not found/.test(run.stderr)) return { stdout: run.stdout, stderr: `nohup: failed to run command '${words[0]}': No such file or directory\n`, exitCode: 127 };
  return { stdout: run.stdout, stderr: run.stderr, exitCode: run.exitCode };
};

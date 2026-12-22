import { gnuQuote } from './shell-errors.js';
import { launch } from './shell-run.js';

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
  return launch('nohup', words, ctx, { form: (word, reason) => `nohup: failed to run command ${gnuQuote(word)}: ${reason}\n` });
};

import { requestPage } from './page-request.js';
import { requestTakeover } from './takeover.js';

const USAGE = 'usage: fx | fx -c | fx -p <prompt> | fx ask <prompt> | fx sessions | fx --version | fx --help | fx check';
const HELP = `${USAGE}\n\nfx is a coding agent that runs libfx's engine surface (createFxEngine, sessions, turns, tools) in the page, with read_file, write_file, edit_file, glob_files, grep_files, Bash and run_code tools over the /workspace files. fx opens an interactive session; fx -p <prompt> runs one prompt and prints the answer; fx -c continues the latest session; fx --resume <id> continues a named one. Set window.THEBIRD_FX to { apiKey, model, provider, baseUrl } (or save them in Settings) first; the default is AI Gateway, and baseUrl (with provider and an optional protocol of openai-chat-completions or anthropic-messages) points fx at a custom provider. The key stays in this page and is never written to /workspace.`;

const configOf = () => {
  const value = globalThis.THEBIRD_FX;
  return value && typeof value === 'object' ? { ...value } : {};
};

const askPage = async (payload, signal) => {
  const reply = await requestPage({ name: 'fx', ...payload }, { signal, timeoutMs: 900000 });
  if (reply.exitCode !== 0) throw Object.assign(new Error(reply.stderr || `fx exited ${reply.exitCode}`), { exitCode: reply.exitCode, stdout: `${reply.stderr || `fx exited ${reply.exitCode}`}\n` });
  return reply.stdout;
};

const flagValue = (argv, names) => {
  const index = argv.findIndex((arg) => names.includes(arg));
  return index === -1 ? null : argv[index + 1] ?? null;
};

export async function fxBuiltin(argv, { signal, stdin } = {}) {
  const [command, ...rest] = argv;
  if (command === '--version' || command === '-v' || command === 'version') return 'fx (in-page engine, libfx surface)';
  if (command === '--help' || command === '-h' || command === 'help') return HELP;
  if (command === 'check') return askPage({ action: 'check' }, signal);
  if (command === 'sessions' || command === '--sessions') return askPage({ action: 'sessions' }, signal);
  const printIndex = argv.findIndex((arg) => arg === '-p' || arg === '--print' || arg === 'ask');
  if (printIndex !== -1) {
    const prompt = [...argv.slice(0, printIndex), ...argv.slice(printIndex + 1)].filter((arg) => arg !== '-c' && arg !== '--continue').join(' ').trim() || (stdin ?? '').trim();
    if (!prompt) throw new Error(USAGE);
    const resume = argv.includes('-c') || argv.includes('--continue') ? 'latest' : flagValue(argv, ['--resume', '-r']);
    return askPage({ action: 'prompt', prompt, resume, trace: argv.includes('--trace') }, signal);
  }
  if (argv.length === 0 || argv.every((arg) => arg === '-c' || arg === '--continue' || arg === '--resume' || arg === '-r' || !arg.startsWith('-'))) {
    const resume = argv.includes('-c') || argv.includes('--continue') ? 'latest' : flagValue(argv, ['--resume', '-r']);
    const initial = argv.filter((arg) => !arg.startsWith('-') && arg !== resume).join(' ').trim();
    const code = await requestTakeover('fx', { fx: configOf(), resume, initial });
    if (code !== 0) throw new Error(`fx exited with status ${code}`);
    return '';
  }
  throw new Error(`fx: unknown option '${command}'\n${USAGE}`);
}

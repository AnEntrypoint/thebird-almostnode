import { requestPage } from './page-request.js';
import { requestTakeover } from './takeover.js';

const USAGE = 'usage: pi | pi -c | pi -p <prompt> | pi ask <prompt> | pi sessions | pi --version | pi --help | pi check';
const HELP = `${USAGE}\n\npi is a coding agent built on pi-agent-core with read, write, edit, ls and bash tools over the /workspace files. pi opens an interactive session; pi -p <prompt> runs one prompt and prints the answer; pi -c continues the latest session; pi --resume <id> continues a named one. Set window.THEBIRD_PI to { apiKey, model, provider, baseUrl } (or save them in Settings) first; baseUrl points pi at any OpenAI-compatible endpoint. The key stays in this page and is never written to /workspace.`;

const configOf = () => {
  const value = globalThis.THEBIRD_PI;
  return value && typeof value === 'object' ? { ...value } : {};
};

const askPage = async (payload, signal) => {
  const reply = await requestPage({ name: 'pi', ...payload }, { signal, timeoutMs: 900000 });
  if (reply.exitCode !== 0) throw Object.assign(new Error(reply.stderr || `pi exited ${reply.exitCode}`), { exitCode: reply.exitCode, stdout: `${reply.stderr || `pi exited ${reply.exitCode}`}\n` });
  return reply.stdout;
};

const flagValue = (argv, names) => {
  const index = argv.findIndex((arg) => names.includes(arg));
  return index === -1 ? null : argv[index + 1] ?? null;
};

export async function piBuiltin(argv, { signal, stdin } = {}) {
  const [command, ...rest] = argv;
  if (command === '--version' || command === '-v' || command === 'version') return 'pi (pi-agent-core 0.73.1, pi-ai 0.73.1)';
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
    const code = await requestTakeover('pi', { pi: configOf(), resume, initial });
    if (code !== 0) throw new Error(`pi exited with status ${code}`);
    return '';
  }
  throw new Error(`pi: unknown option '${command}'\n${USAGE}`);
}

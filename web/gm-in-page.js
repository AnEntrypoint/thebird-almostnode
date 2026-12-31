import { page } from './page-link.js';
import { attended } from './tty.js';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from './shims/fs.js';

const USAGE = 'usage: gm | gm -c | gm -p <prompt> | gm ask <prompt> | gm sessions | gm panel list|new <name>|rm <name> | gm --version | gm --help | gm check';
const HELP = `${USAGE}\n\ngm is a coding agent that runs the gm engine surface (createGmEngine, sessions, turns, tools) in the page, with read_file, write_file, edit_file, glob_files, grep_files, Bash and run_code tools over the /workspace files. gm opens an interactive session; gm -p <prompt> runs one prompt and prints the answer; gm -c continues the latest session; gm --resume <id> continues a named one. Set window.THEBIRD_GM to { apiKey, model, provider, baseUrl } (or save them in Settings) first; the default is AI Gateway, and baseUrl (with provider and an optional protocol of openai-chat-completions or anthropic-messages) points gm at a custom provider. The key stays in this page and is never written to /workspace. A subscription the agent makes with events_on (timer, terminal, files, servers, craft) wakes its saved session in a terminal tab, with the follow-up as the first message, even when no gm session is open.`;

const configOf = () => {
  const value = globalThis.THEBIRD_GM;
  return value && typeof value === 'object' ? { ...value } : {};
};

const askPage = async (payload, signal) => {
  const reply = await page.request({ name: 'gm', ...payload }, signal);
  if (reply.exitCode !== 0) throw Object.assign(new Error(reply.stderr || `gm exited ${reply.exitCode}`), { exitCode: reply.exitCode, stdout: `${reply.stderr || `gm exited ${reply.exitCode}`}\n` });
  return reply.stdout;
};

const flagValue = (argv, names) => {
  const index = argv.findIndex((arg) => names.includes(arg));
  return index === -1 ? null : argv[index + 1] ?? null;
};

const PANELS = '/workspace/panels';

const panelCommand = ([action, name]) => {
  const dir = `${PANELS}/${name}`;
  if (action === 'list') return `${(existsSync(PANELS) ? readdirSync(PANELS).filter((entry) => existsSync(`${PANELS}/${entry}/index.html`)) : []).join('\n')}\n`;
  if (!/^[A-Za-z0-9._-]+$/.test(name ?? '')) throw new Error('usage: gm panel list | gm panel new <name> | gm panel rm <name>');
  if (action === 'rm') return rmSync(dir, { recursive: true, force: true }) ?? `removed ${name}\n`;
  if (action !== 'new') throw new Error('usage: gm panel list | gm panel new <name> | gm panel rm <name>');
  if (existsSync(dir)) throw new Error(`panel ${name} already exists`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/index.html`, `<h1>${name}</h1>\n`);
  return `created ${dir}/index.html\n`;
};

export async function gmBuiltin(argv, { signal, stdin, env } = {}) {
  const [command, ...rest] = argv;
  if (command === '--version' || command === '-v' || command === 'version') return 'gm (in-page engine)';
  if (command === '--help' || command === '-h' || command === 'help') return HELP;
  if (command === 'panel') return panelCommand(rest);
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
    if (!attended(env)) throw new Error('gm: an interactive gm session waits for a person typing at a thebird terminal, and this shell has none; run `gm -p "your prompt"` to get one answer');
    const resume = argv.includes('-c') || argv.includes('--continue') ? 'latest' : flagValue(argv, ['--resume', '-r']);
    const initial = argv.filter((arg) => !arg.startsWith('-') && arg !== resume).join(' ').trim();
    const code = await page.takeover({ gm: configOf(), resume, initial });
    if (code !== 0) throw new Error(`gm exited with status ${code}`);
    return '';
  }
  throw new Error(`gm: unknown option '${command}'\n${USAGE}`);
}

const USAGE = 'usage: gm | gm -c | gm -p <prompt> | gm ask <prompt> | gm sessions | gm --version | gm --help | gm check';
const HELP = `${USAGE}\n\ngm is a coding agent that runs the gm engine surface (createGmEngine, sessions, turns, tools) in the page, with read_file, write_file, edit_file, glob_files, grep_files, Bash and run_code tools on the Linux machine of this page. gm opens an interactive session; gm -p <prompt> runs one prompt and prints the answer; gm -c continues the latest session; gm --resume <id> continues a named one. Set window.THEBIRD_GM to { apiKey, model, provider, baseUrl } (or save them in Settings) first; the default is AI Gateway, and baseUrl (with provider and an optional protocol of openai-chat-completions or anthropic-messages) points gm at a custom provider. The key stays in this page and is never written to /workspace. A subscription the agent makes with events_on (timer, terminal, files, servers, craft) wakes its saved session in a terminal tab, with the follow-up as the first message, even when no gm session is open.`;

const askPage = async (payload, request) => {
  const reply = await request({ name: 'gm', ...payload });
  if (reply.exitCode !== 0) throw Object.assign(new Error(reply.stderr || `gm exited ${reply.exitCode}`), { exitCode: reply.exitCode, stdout: `${reply.stderr || `gm exited ${reply.exitCode}`}\n` });
  return reply.stdout;
};

const flagValue = (argv, names) => {
  const index = argv.findIndex((arg) => names.includes(arg));
  return index === -1 ? null : argv[index + 1] ?? null;
};

export async function gmBuiltin(argv, { request, takeover, stdin }) {
  const [command] = argv;
  if (command === '--version' || command === '-v' || command === 'version') return 'gm (in-page engine)\n';
  if (command === '--help' || command === '-h' || command === 'help') return `${HELP}\n`;
  if (command === 'check') return askPage({ action: 'check' }, request);
  if (command === 'sessions' || command === '--sessions') return askPage({ action: 'sessions' }, request);
  const printIndex = argv.findIndex((arg) => arg === '-p' || arg === '--print' || arg === 'ask');
  if (printIndex !== -1) {
    const prompt = [...argv.slice(0, printIndex), ...argv.slice(printIndex + 1)].filter((arg) => arg !== '-c' && arg !== '--continue').join(' ').trim() || (await stdin()).trim();
    if (!prompt) throw new Error(USAGE);
    const resume = argv.includes('-c') || argv.includes('--continue') ? 'latest' : flagValue(argv, ['--resume', '-r']);
    return askPage({ action: 'prompt', prompt, resume, trace: argv.includes('--trace') }, request);
  }
  if (argv.length === 0 || argv.every((arg) => arg === '-c' || arg === '--continue' || arg === '--resume' || arg === '-r' || !arg.startsWith('-'))) {
    const resume = argv.includes('-c') || argv.includes('--continue') ? 'latest' : flagValue(argv, ['--resume', '-r']);
    const initial = argv.filter((arg) => !arg.startsWith('-') && arg !== resume).join(' ').trim();
    const code = await takeover({ resume, initial });
    if (code !== 0) throw new Error(`gm exited with status ${code}`);
    return '';
  }
  throw new Error(`gm: unknown option '${command}'\n${USAGE}`);
}

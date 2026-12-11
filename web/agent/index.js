import { asyncFunctionSandbox, runLoop } from './loop.js';
import { createProvider } from './provider.js';
import { createSession, latestSessionId, loadSession } from './session.js';
import { createTools, execFs } from './tools.js';

export { asyncFunctionSandbox } from './loop.js';
export { createProvider } from './provider.js';
export { createSession, loadSession } from './session.js';
export { createTools, execFs } from './tools.js';

export const VERSION = '0.1.0';
export const USAGE = 'usage: agent <prompt...> | agent --continue [prompt...] | agent --session <id> [prompt...] | agent --max-steps <n> <prompt...> | agent --version | agent --help';
const HELP = `${USAGE}\n\nagent is a small coding agent. Each step the model writes one JavaScript program that calls read, write, edit, ls, grep, bash and done; only the program's output goes back to the model. Sessions are kept under /workspace/.thebird/agent/. Configure the model with window.THEBIRD_FX, as for fx.`;

const MODULE_NAME = 'tools';

export const jzProgram = (source, names) => `import { ${names.join(', ')} } from '${MODULE_NAME}';\nexport const main = async () => {\n${source}\n};\n`;

export const jzSandbox = (runJz) => ({ run: ({ source, tools, cwd, signal }) => runJz({ source: jzProgram(source, Object.keys(tools)), argv: [], cwd, imports: { [MODULE_NAME]: tools }, signal }) });

export const runAgent = async ({ prompt, cwd = '/workspace', signal, onEvent, sandbox = asyncFunctionSandbox, provider, tools, session, fs, exec, ...options }) => {
  const files = fs ?? (exec ? execFs(exec) : undefined);
  return runLoop({
    ...options,
    prompt,
    cwd,
    signal,
    onEvent,
    sandbox,
    provider: provider ?? createProvider(),
    tools: tools ?? createTools({ fs: files, exec, cwd }),
    session: session ?? createSession({ fs: files }),
  });
};

const parseArgs = (argv) => {
  const parsed = { words: [], continue: false, session: null, maxSteps: undefined };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (parsed.words.length === 0 && (arg === '--continue' || arg === '-c')) parsed.continue = true;
    else if (parsed.words.length === 0 && (arg === '--session' || arg === '-s')) parsed.session = argv[++index];
    else if (parsed.words.length === 0 && arg === '--max-steps') parsed.maxSteps = Number(argv[++index]);
    else parsed.words.push(arg);
  }
  return parsed;
};

export async function agentBuiltin(argv, { signal, cwd = '/workspace', exec, fs, sandbox, provider, onEvent, ...options } = {}) {
  const [first] = argv;
  if (first === '--version' || first === '-V') return `agent ${VERSION}`;
  if (first === '--help' || first === '-h') return HELP;
  const args = parseArgs(argv);
  if (args.session === undefined || Number.isNaN(args.maxSteps)) throw new Error(USAGE);
  if (!args.words.length && !args.continue && !args.session) throw new Error(USAGE);
  const files = fs ?? (exec ? execFs(exec) : null);
  if (!files) throw new Error('agent needs a file system or a shell to run in');
  let session = createSession({ fs: files });
  if (args.session || args.continue) {
    const id = args.session ?? await latestSessionId(files);
    if (!id) throw new Error('agent: no session to continue');
    session = await loadSession({ fs: files, id });
  }
  const result = await runAgent({ ...options, prompt: args.words.join(' ') || 'Continue.', cwd, signal, onEvent, sandbox, provider, session, fs: files, exec, maxSteps: args.maxSteps });
  if (result.status === 'aborted') throw new Error('cancelled');
  const note = result.status === 'max_steps' ? `${result.text}; resume with agent --session ${result.sessionId}` : `[session ${result.sessionId}, ${result.steps} steps]`;
  return result.status === 'max_steps' ? note : `${result.text}\n${note}`;
}

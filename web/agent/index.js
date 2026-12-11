import { asyncFunctionSandbox, runLoop } from './loop.js';
import { createProvider } from './provider.js';
import { createSession, latestSessionId, loadSession } from './session.js';
import { execFs } from './tools.js';
import { createVerbs, hostCall, verbAliases, verbCatalog } from './verbs.js';

export { asyncFunctionSandbox } from './loop.js';
export { createProvider } from './provider.js';
export { createSession, loadSession } from './session.js';
export { execFs } from './tools.js';
export { createVerbs, hostCall, verbCatalog } from './verbs.js';
export { createFx } from './loop.js';

export const VERSION = '0.1.0';
export const USAGE = 'usage: agent <prompt...> | agent --continue [prompt...] | agent --session <id> [prompt...] | agent --max-steps <n> <prompt...> | agent --version | agent --help';
const HELP = `${USAGE}\n\nagent is a small coding agent. The model has one tool, run_code, whose body calls the fx verbs read_file, write_file, edit_file, glob_files, grep_files, shell and fetch; the body's return value and console output go back to the model as {ok, value, console}. Sessions are kept under /workspace/.thebird/agent/. Configure the model with window.THEBIRD_FX, as for fx.`;

const MODULE_NAME = 'fx_host';

export const jzProgram = (body, catalog = verbCatalog(), aliases = verbAliases()) => {
  const names = catalog.map((verb) => verb.name);
  const entries = [...names.map((name) => [name, name]), ...Object.entries(aliases).filter(([, target]) => names.includes(target))];
  return [
    `import { call } from '${MODULE_NAME}';`,
    `const __catalog = JSON.parse(${JSON.stringify(JSON.stringify(catalog))});`,
    'const __invoke = async (name, args) => {',
    '  const reply = JSON.parse(await call(name, JSON.stringify(args === undefined ? {} : args)));',
    '  if (reply.ok === false) throw new Error(reply.error);',
    '  return reply.text;',
    '};',
    'const fx = {',
    ...entries.map(([alias, name]) => `  ${alias}: (args) => __invoke('${name}', args),`),
    '  verbs: (args) => {',
    '    if (args && args.names) return __catalog.map((verb) => verb.name);',
    '    if (args && args.name !== undefined) {',
    '      const found = __catalog.find((verb) => verb.name === args.name);',
    "      if (!found) throw new Error('unknown verb: ' + args.name);",
    '      return found;',
    '    }',
    '    return __catalog;',
    '  },',
    '};',
    'export const main = async () => {',
    '  const __value = await (async () => {',
    body,
    '  })();',
    "  return __value === undefined ? 'null' : JSON.stringify(__value);",
    '};',
    '',
  ].join('\n');
};

export const jzSandbox = (runJz) => ({
  async run({ body, call, catalog, aliases, cwd, signal }) {
    const raw = await runJz({ source: jzProgram(body, catalog, aliases), argv: [], cwd, imports: { [MODULE_NAME]: { call } }, signal });
    let result;
    try {
      result = typeof raw.result === 'string' ? JSON.parse(raw.result) : raw.result;
    } catch {
      result = raw.result;
    }
    return { ...raw, result };
  },
});

export const runAgent = async ({ prompt, cwd = '/workspace', signal, onEvent, sandbox = asyncFunctionSandbox, provider, verbs, session, fs, exec, ...options }) => {
  const files = fs ?? (exec ? execFs(exec) : undefined);
  return runLoop({
    ...options,
    prompt,
    cwd,
    signal,
    onEvent,
    sandbox,
    provider: provider ?? createProvider(),
    call: hostCall(verbs ?? createVerbs({ fs: files, exec, cwd })),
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

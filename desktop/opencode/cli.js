import { modelRef, parse, Usage } from './args.js';
import { styles } from './render.js';
import { createInput, createPrompt } from './terminal.js';
import { runShell, runTurn } from './turn.js';
import { KEYS, NO_MODEL, ZEN } from './words.js';

export const VERSION = '2.6.7';
const HELP = `opencode ${VERSION}, running in this page (no emulation)

  opencode                      its full-screen interface; -c continue, -s ID, -m provider/model, --agent, --auto
  opencode chat                 a line-by-line chat; /help lists the commands
  opencode run "message"        one turn; -c continue, -s ID, -m provider/model, --agent, --auto, --format json, -f file
  opencode models [provider]    models your keys reach
  opencode session list|delete ID
  opencode auth login|list|logout [provider]
  opencode upstream ...         the Linux build of all of opencode in the emulated CPU, much slower

Keys come from the environment (${KEYS}, ...) or auth login.
Zen and Go models need a relay on your computer. Sessions are kept by the browser and survive reloads.`;
const CHAT_HELP = `/new  /sessions  /resume N  /models  /model provider/model  /agent NAME  /exit
!command runs it in the machine; Esc or Ctrl-C stops an answer; Ctrl-D leaves`;

export const main = async (io, { client, ready }) => {
  const color = io.tty.stdout && !io.env.NO_COLOR;
  const style = styles(color);
  const out = (text) => io.out(text);
  const err = (text) => io.err(text);
  const location = { directory: io.cwd };
  const fail = (message) => {
    err(`${style.red('error:')} ${message}\n`);
    return 1;
  };
  let parsed;
  try {
    parsed = parse(io.argv);
  } catch (error) {
    if (error instanceof Usage) return fail(error.message);
    throw error;
  }
  const { flags, words } = parsed;
  if (flags.help) return out(`${HELP}\n`), 0;
  if (flags.version) return out(`${VERSION}\n`), 0;
  const [command = 'chat', ...args] = words;
  const auto = Boolean(flags.auto || flags.yolo || flags['dangerously-skip-permissions']);
  await ready(io.cwd);

  const listModels = async (provider) => (await client.model.list({ location })).data.filter((model) => !provider || model.providerID === provider);

  const unreachable = (providerID) => !io.relayed && providerID.startsWith('opencode');

  const named = (text) => {
    const model = modelRef(text);
    if (unreachable(model.providerID)) throw new Usage(ZEN);
    return model;
  };

  const preferred = async () => (await client.model.default({ location })).data;

  const chooseModel = async (session) => {
    if (flags.model) return named(flags.model);
    if (session?.model && !unreachable(session.model.providerID)) return undefined;
    const found = await preferred();
    if (!found) throw new Usage(NO_MODEL);
    return session?.model ? { providerID: found.providerID, id: found.id } : undefined;
  };

  const latest = async () => (await client.session.list({ directory: io.cwd, order: 'desc', limit: 50, parentID: null })).data.sort((left, right) => right.time.updated - left.time.updated);

  const openSession = async ({ resume = flags.continue, id = flags.session } = {}) => {
    let session;
    if (id) session = await client.session.get({ sessionID: id }).catch(() => undefined);
    else if (resume) session = (await latest())[0];
    if (id && !session && !id.startsWith('ses')) throw new Usage(`session ids start with ses, not ${id}`);
    if (session && flags.fork) session = await client.session.fork({ sessionID: session.id });
    const model = await chooseModel(session);
    if (!session) return client.session.create({ location, ...(id && { id }), ...(flags.title && { title: flags.title }), ...(flags.agent && { agent: flags.agent }), ...(model && { model }) });
    if (flags.agent) await client.session.switchAgent({ sessionID: session.id, agent: flags.agent });
    if (model) await client.session.switchModel({ sessionID: session.id, model });
    return session;
  };

  const filesOf = (names) => names.map((name) => {
    const path = name.startsWith('/') ? name : `${io.cwd.replace(/\/$/, '')}/${name}`;
    return { uri: `file://${encodeURI(path)}`, name: path.slice(path.lastIndexOf('/') + 1) };
  });

  const turn = async (session, send, options = {}) => {
    const done = await runTurn({ client, sessionID: session.id, send, format: flags.format, thinking: flags.thinking, auto, out, err, style, signal: io.signal, ...options });
    if (done.failure?.type === 'provider.no-route') err(`${NO_MODEL}\n`);
    return done;
  };

  const promptOf = (session, text) => (id) => client.session.prompt({ sessionID: session.id, id, text, files: filesOf(flags.file), delivery: 'steer' });

  const run = async () => {
    const piped = io.tty.stdin ? '' : await createInput(io.read, false).rest();
    const text = [args.join(' '), piped].filter(Boolean).join('\n');
    if (!text) return fail('run needs a message');
    if (flags.format && !['default', 'json'].includes(flags.format)) return fail('--format is default or json');
    const session = await openSession();
    const { failure } = await turn(session, promptOf(session, text));
    return failure ? 1 : 0;
  };

  const models = async () => {
    if (args[0] && unreachable(args[0])) return fail(ZEN);
    const found = await listModels(args[0]);
    if (!found.length) return fail(NO_MODEL);
    out(found.map((model) => `${model.providerID}/${model.id}`).sort().join('\n') + '\n');
    return 0;
  };

  const sessionLine = (session) => `${session.id}  ${new Date(session.time.updated).toISOString().slice(0, 16).replace('T', ' ')}  ${session.title ?? '(untitled)'}`;

  const sessions = async () => {
    const [action = 'list', id] = args;
    if (action === 'list') {
      const found = (await latest()).slice(0, Number(flags['max-count'] ?? 50));
      out(found.length ? `${found.map(sessionLine).join('\n')}\n` : 'no sessions here yet\n');
      return 0;
    }
    if (action === 'delete' && id) {
      await client.session.remove({ sessionID: id });
      out(`deleted ${id}\n`);
      return 0;
    }
    return fail('use: opencode session list, or opencode session delete ID');
  };

  const auth = async () => {
    const [action = 'list', name] = args;
    const integrations = (await client.integration.list({ location })).data;
    const connected = integrations.filter((each) => each.connections.length);
    if (action === 'list' || action === 'ls') {
      out(connected.length ? `${connected.map((each) => `${each.id}: ${each.connections.map((connection) => connection.type === 'env' ? connection.name : connection.label ?? connection.type).join(', ')}`).join('\n')}\n` : 'no keys yet\n');
      return 0;
    }
    if (action === 'logout') {
      const credentials = connected.filter((each) => !name || each.id === name).flatMap((each) => each.connections.filter((connection) => connection.type === 'credential'));
      for (const credential of credentials) await client.credential.remove({ credentialID: credential.id, location });
      out(`removed ${credentials.length}\n`);
      return 0;
    }
    if (action !== 'login') return fail('use: opencode auth login|list|logout [provider]');
    const input = createInput(io.read, io.raw);
    const prompt = createPrompt({ input, write: out, raw: io.raw, cols: io.cols, waiting: io.waiting });
    const wanted = name ?? (io.tty.stdin ? (await prompt.ask('provider (openrouter, anthropic, openai, synthetic, ...): '))?.trim() : undefined);
    const integration = integrations.find((each) => each.id === wanted || each.name?.toLowerCase() === wanted?.toLowerCase());
    if (!integration) return fail(`unknown provider ${wanted ?? ''}`);
    if (unreachable(integration.id)) return fail(ZEN);
    if (!integration.methods.some((method) => method.type === 'key')) return fail(`${integration.id} takes no API key here; browser sign-ins need opencode upstream`);
    const key = io.tty.stdin ? await prompt.ask('API key: ', { secret: true }) : await input.rest();
    if (!key?.trim()) return fail('no key given');
    await client.integration.connect.key({ integrationID: integration.id, key: key.trim(), location });
    out(`saved the ${integration.id} key in this browser\n`);
    return 0;
  };

  const agents = async () => {
    out((await client.agent.list({ location })).data.filter((agent) => !agent.hidden).map((agent) => `${agent.id}  ${agent.description ?? ''}`).join('\n') + '\n');
    return 0;
  };

  const chat = async () => {
    if (!io.tty.stdin) return run();
    const input = createInput(io.read, io.raw);
    const prompt = createPrompt({ input, write: out, raw: io.raw, cols: io.cols, waiting: io.waiting });
    let session = flags.continue || flags.session ? await openSession() : undefined;
    let listed = [];
    const current = async () => (session ??= await openSession({ resume: false, id: undefined }));
    const describe = async () => {
      const info = session && (await client.session.get({ sessionID: session.id }));
      const model = info?.model ?? (flags.model ? named(flags.model) : await preferred());
      return model ? `${model.providerID}/${model.id}` : 'no model yet';
    };
    const shown = await describe();
    out(`${style.bold('opencode')} ${VERSION} ${style.dim(`${shown} · ${io.cwd} · /help`)}\n`);
    if (shown === 'no model yet') out(`${style.yellow('!')} ${NO_MODEL}\n`);
    if (session) out(style.dim(`continuing ${sessionLine(session)}\n`));

    const answer = async (send) => {
      const stopper = new AbortController();
      let unwatch = () => {};
      const stop = () => stopper.abort();
      io.signal.addEventListener('abort', stop, { once: true });
      const watch = () => input.watch((key) => {
        if (key.name !== 'escape' && key.char !== '\u0003') return false;
        stop();
        return true;
      });
      const ask = io.raw ? async (label) => {
        unwatch();
        const reply = await prompt.ask(label);
        unwatch = watch();
        return reply;
      } : (label) => prompt.ask(label);
      if (io.raw) unwatch = watch();
      try {
        await turn(await current(), send, { ask, signal: stopper.signal });
      } catch (error) {
        err(`${style.red(error.message)}\n`);
      } finally {
        unwatch();
        io.signal.removeEventListener('abort', stop);
      }
    };

    const slash = async (name, rest) => {
      if (name === 'help') out(`${CHAT_HELP}\n`);
      else if (name === 'new' || name === 'clear') session = undefined;
      else if (name === 'sessions') {
        listed = (await latest()).slice(0, 20);
        out(listed.length ? `${listed.map((each, at) => `${String(at + 1).padStart(2)}. ${sessionLine(each)}`).join('\n')}\n` : 'none yet\n');
      } else if (name === 'resume') {
        const found = listed[Number(rest) - 1] ?? (rest ? await client.session.get({ sessionID: rest }) : (await latest())[0]);
        if (!found) out('no such session\n');
        else {
          session = found;
          out(style.dim(`continuing ${sessionLine(found)}\n`));
        }
      } else if (name === 'models') out(`${(await listModels(rest || undefined)).map((model) => `${model.providerID}/${model.id}`).sort().join('\n')}\n`);
      else if (name === 'model') {
        if (rest && session) await client.session.switchModel({ sessionID: session.id, model: named(rest) });
        else if (rest) session = await client.session.create({ location, model: named(rest) });
        out(style.dim(`model ${await describe()}\n`));
      } else if (name === 'agent') {
        if (rest) await client.session.switchAgent({ sessionID: (await current()).id, agent: rest });
        else await agents();
      } else {
        const custom = (await client.command.list({ location })).data.find((each) => each.name === name);
        if (!custom) out(`unknown command /${name}; ${CHAT_HELP}\n`);
        else {
          const target = await current();
          await answer((id) => client.session.command({ sessionID: target.id, name, text: rest }));
        }
      }
    };

    let first = flags.prompt ?? '';
    for (;;) {
      const line = first || (await prompt.ask(`${style.green('›')} `));
      first = '';
      if (line === null) break;
      if (line === undefined) {
        const again = await prompt.ask(style.dim('Ctrl-C again to leave › '));
        if (again === undefined || again === null) break;
        first = again;
        continue;
      }
      const text = line.trim();
      if (!text) continue;
      if (text === '/exit' || text === '/quit' || text === 'exit') break;
      try {
        if (text.startsWith('/')) {
          const [name, ...rest] = text.slice(1).split(/\s+/);
          await slash(name, rest.join(' '));
        } else if (text.startsWith('!')) {
          out(await runShell({ client, sessionID: (await current()).id, command: text.slice(1) }));
        } else {
          const target = await current();
          await answer(promptOf(target, text));
        }
      } catch (error) {
        err(`${style.red(error.message)}\n`);
      }
    }
    return 0;
  };

  const commands = { run, models, session: sessions, sessions, auth, providers: auth, agent: agents, agents, chat };
  const chosen = commands[command];
  if (!chosen) return fail(`the page's opencode has no ${command}; \`opencode upstream ${command}\` runs the full Linux build`);
  try {
    return await chosen();
  } catch (error) {
    if (error instanceof Usage) return fail(error.message);
    throw error;
  }
};

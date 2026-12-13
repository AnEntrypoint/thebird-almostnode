const OUTPUT_TAIL = 2000;
const MAX_QUEUED = 200;
const MAX_FILES_PER_FLUSH = 50;
const UNWATCHED = /\/(?:\.gm|\.git|\.thebird[^/]*|node_modules)(?:\/|$)/;
const GM_COMMAND = /^\s*gm(?:\s|$)/;

const SOURCE_TABLE = {
  terminal: {
    about: 'A command typed in a terminal tab finished. Commands of gm itself and the agent\'s own Bash calls are not reported.',
    extra: { command: ['string', 'the command line'], tab: ['string', 'the terminal tab key'] },
    types: { exit: ['number', 'the exit code'], output: ['string', `the last ${OUTPUT_TAIL} characters it printed (none when it printed nothing)`] },
    example: { type: 'exit', filter: { type: 'exit', value: 1 }, prompt: 'the command failed; read the terminal and say why' },
  },
  files: {
    about: 'A file under /workspace was written or removed (by a command, the agent, a panel or the desktop). Folders and .gm, .git, .thebird and node_modules are not reported.',
    extra: {},
    types: { write: ['string', 'the absolute path'], remove: ['string', 'the absolute path'] },
    example: { type: 'write', filter: { type: 'write', value: '/workspace/notes/' }, prompt: 'a note changed; read it and update the summary' },
  },
  servers: {
    about: 'A server in a terminal tab started or stopped listening.',
    extra: { tab: ['string', 'the terminal tab key'] },
    types: { listen: ['number', 'the port'], close: ['number', 'the port'] },
    example: { type: 'listen', filter: { type: 'listen' }, prompt: 'a server started; open it and check it answers' },
  },
  features: {
    about: 'A feature card on the page was registered, updated or removed.',
    extra: {},
    types: { register: ['string', 'the feature id'], update: ['string', 'the feature id'], remove: ['string', 'the feature id'], clear: ['string', 'empty'] },
    example: { type: 'update', filter: { type: 'update', value: 'build-status' }, prompt: 'the build card changed; read it' },
  },
  craft: {
    about: 'A craft app finished loading, has a newer build waiting, or failed to load.',
    extra: { version: ['string', 'the running build (loaded) or the waiting build (newer-build)'], detail: ['string', 'what happened (newer-build, failed)'] },
    types: { loaded: ['string', 'the app name'], 'newer-build': ['string', 'the app name'], failed: ['string', 'the app name'] },
    example: { type: 'failed', filter: { type: 'failed' }, prompt: 'a craft app failed to load; read the load steps with thebird_craft status' },
  },
};

const definitionOf = (name, { about, extra, types, example }) => ({
  name,
  description: `${about} Each event has a type and a value.`,
  fields: {
    type: { type: 'string', description: `one of ${Object.keys(types).join(', ')}` },
    value: { type: [...new Set(Object.values(types).map(([kind]) => kind))].join(' or '), description: Object.entries(types).map(([type, [, meaning]]) => `${type}: ${meaning}`).join('; ') },
    ...Object.fromEntries(Object.entries(extra).map(([field, [kind, meaning]]) => [field, { type: kind, description: meaning }])),
  },
  example: `events_on({ source: "${name}", filter: ${JSON.stringify(example.filter)}, action: { type: "prompt", prompt: ${JSON.stringify(example.prompt)} } })`,
});

export const sourceDefinitions = (names = Object.keys(SOURCE_TABLE)) => names.map((name) => {
  if (!Object.hasOwn(SOURCE_TABLE, name)) throw new TypeError(`unknown host event source "${name}"; known: ${Object.keys(SOURCE_TABLE).join(', ')}`);
  return definitionOf(name, SOURCE_TABLE[name]);
});

export const isWatchedPath = (path) => String(path).startsWith('/workspace/') && !UNWATCHED.test(path);

export const isGmCommand = (command) => GM_COMMAND.test(command);

export const outputTail = (text) => String(text ?? '').slice(-OUTPUT_TAIL);

export const FS_EVENTS = {
  write: ({ path }) => [['write', path]],
  remove: ({ path }) => [['remove', path]],
  rename: ({ from, to }) => [['remove', from], ['write', to]],
  copy: ({ to }) => [['write', to]],
};

export const changesOf = (pending) => pending
  .filter(({ path, dir }) => !dir && isWatchedPath(path))
  .slice(0, MAX_FILES_PER_FLUSH)
  .map(({ path, op }) => ({ type: op === 'delete' ? 'remove' : 'write', path }));

export const createAgentEvents = ({ onError = (error, source) => console.warn(`agent event ${source} was not delivered:`, error) } = {}) => {
  let hub = null;
  const queued = [];
  const send = (source, event) => hub.emit(source, event).catch((error) => onError(error, source));
  return {
    get bound() {
      return hub !== null;
    },
    bind(next) {
      hub = next;
      for (const [source, event] of queued.splice(0)) send(source, event);
    },
    define(name, spec) {
      if (Object.hasOwn(SOURCE_TABLE, name)) throw new TypeError(`host event source "${name}" is already defined`);
      SOURCE_TABLE[name] = spec;
      hub?.addSource(definitionOf(name, spec));
    },
    emit(source, type, value, extra = {}) {
      if (!Object.hasOwn(SOURCE_TABLE, source)) throw new TypeError(`unknown host event source "${source}"`);
      if (!Object.hasOwn(SOURCE_TABLE[source].types, type)) throw new TypeError(`host event source ${source} has no type "${type}"; types: ${Object.keys(SOURCE_TABLE[source].types).join(', ')}`);
      const event = { type, value, ...extra };
      if (hub) {
        send(source, event);
        return;
      }
      queued.push([source, event]);
      if (queued.length > MAX_QUEUED) queued.shift();
    },
  };
};

export const terminalRunReporter = (events, tab) => (command, result) => {
  if (isGmCommand(command)) return;
  events.emit('terminal', 'exit', result?.exitCode ?? null, { command, tab });
  const tail = outputTail(result?.output);
  if (tail) events.emit('terminal', 'output', tail, { command, tab });
};

export const createWakeQueue = (runLine) => {
  const entries = new Map();
  const keyOf = (sessionId) => sessionId ?? 'latest';
  return {
    has: (sessionId) => entries.has(keyOf(sessionId)),
    add(sessionId, text) {
      const key = keyOf(sessionId);
      const first = !entries.has(key);
      const entry = entries.get(key) ?? { texts: [], waiters: [] };
      entries.set(key, entry);
      entry.texts.push(text);
      const settled = new Promise((resolve, reject) => entry.waiters.push({ resolve, reject }));
      if (first) runLine(sessionId ? `gm --resume ${sessionId}` : 'gm -c');
      return settled;
    },
    take(resume) {
      const entry = entries.get(resume);
      entries.delete(resume);
      return {
        texts: entry?.texts ?? [],
        settle: (error) => {
          for (const waiter of entry?.waiters ?? []) (error ? waiter.reject(error) : waiter.resolve());
        },
      };
    },
  };
};

export const agentEvents = createAgentEvents();

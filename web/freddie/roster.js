const PAGE = {
  credentials: ['plugins.js', 'PageCredentials'],
  fs: ['plugins.js', 'ThebirdFileSystem'],
  shell: ['plugins.js', 'ThebirdShell'],
  settings: ['plugins-ui.js', 'PageSettings'],
  storage: ['plugins-ui.js', 'PageStorage'],
  'session-persistence': ['plugins-ui.js', 'PageSessionPersistence'],
  attachments: ['plugins-ui.js', 'PageAttachments'],
  'model-catalog': ['plugins-ui.js', 'PageModelCatalog'],
  'tool-thebird': ['plugins-tools.js', 'ThebirdTools'],
  'events': ['plugins-events.js', 'ThebirdEvents'],
  connection: ['plugins-typert.js', 'PageConnection'],
  'typert-manifests': ['plugins-typert.js', 'PageTypertManifests'],
};

const FREDDIE_NAMES = { jobs: 'jobs-local', 'directory-picker': 'host-directory-picker-browse', 'api-gateway': 'host-apiproxy', typert: 'typert-registry', 'typert-gateway': 'api-gateway', 'plugin-inventory': 'host-plugin-inventory', 'workspace-files': 'api-workspace-files' };

const pageName = (id) => `@thebird/freddie-${id}`;

const nameOf = (id) => (id in PAGE ? pageName(id) : `@freddie/freddie-${FREDDIE_NAMES[id] ?? id}`);

export const PAGE_PLUGINS = Object.fromEntries(Object.entries(PAGE).map(([id, module]) => [pageName(id), module]));

const CONFIGS = {
  'agent-default-model': ({ provider, model }) => ({ provider, model }),
  'system-prompt': () => ({ persona: 'You are a coding agent powered by the {{model}} model. Your working directory is {{cwd}}.' }),
  'agent-loop': () => ({ agents: [] }),
  'agent-gm': ({ provider, baseUrl, model, protocol = 'openai-chat-completions', credentialRef = 'THEBIRD_GM_API_KEY' }) => ({ providers: [{ name: provider, baseUrl, protocol, models: [model], credentialRef }] }),
  'model-catalog': ({ provider, model }) => ({ provider, name: provider, models: [model] }),
  'api-gateway': () => ({ nativeOpen: false }),
};

const PAGE_IDS = ['llm', 'session', 'agent', 'agent-default-model', 'credentials', 'tools', 'tool-thebird', 'events', 'system-prompt', 'fs', 'fs-observation-policy', 'tool-fs', 'shell', 'shell-env', 'jobs', 'tool-bash', 'tool-jobs', 'agent-loop', 'agent-gm'];

const UI_IDS = ['settings', 'storage', 'session-persistence', 'attachments', 'model-catalog', 'session-projection', 'subagent', 'session-query', 'terminal', 'user-questions', 'directory-picker', 'workspace', 'api-gateway', 'typert', 'typert-gateway', 'connection', 'typert-manifests', 'commands', 'session-artifacts', 'plugin-inventory', 'workspace-files', 'cordis-host-runner'];

const roster = (ids) => (options) => ids.map((id) => ({ id, name: nameOf(id), ...(CONFIGS[id] ? { config: CONFIGS[id](options) } : {}) }));

export const pageRoster = roster(PAGE_IDS);

export const uiRoster = roster([...PAGE_IDS, ...UI_IDS]);

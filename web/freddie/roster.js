import { CREDENTIAL_REF, GM_ROUTE, LEGACY_ROUTE } from './gm-link.js';

const PAGE = {
  credentials: ['plugins.js', 'PageCredentials'],
  fs: ['plugins.js', 'ThebirdFileSystem'],
  shell: ['plugins.js', 'ThebirdShell'],
  settings: ['plugins-settings.js', 'PageSettings'],
  storage: ['plugins-ui.js', 'PageStorage'],
  'session-persistence': ['plugins-ui.js', 'PageSessionPersistence'],
  attachments: ['plugins-ui.js', 'PageAttachments'],
  'tool-thebird': ['plugins-tools.js', 'ThebirdTools'],
  'events': ['plugins-events.js', 'ThebirdEvents'],
  connection: ['plugins-typert.js', 'PageConnection'],
  'typert-manifests': ['plugins-typert.js', 'PageTypertManifests'],
  presets: ['plugins-presets.js', 'PagePresets'],
};

const FREDDIE_NAMES = { jobs: 'jobs-local', 'directory-picker': 'host-directory-picker-browse', 'api-gateway': 'host-apiproxy', typert: 'typert-registry', 'typert-gateway': 'api-gateway', 'plugin-inventory': 'host-plugin-inventory', 'workspace-files': 'api-workspace-files' };

const pageName = (id) => `@thebird/freddie-${id}`;

const nameOf = (id) => (id in PAGE ? pageName(id) : `@freddie/freddie-${FREDDIE_NAMES[id] ?? id}`);

export const PAGE_PLUGINS = Object.fromEntries(Object.entries(PAGE).map(([id, module]) => [pageName(id), module]));

const SUBAGENT_BOUNDS = { maxChildren: 0, idleRetireMs: 0 };

const STANDARD_PERSONA = 'You are a coding agent powered by the {{model}} model. Your working directory is {{cwd}}.';

const SUPERAGENT_PERSONA = 'You are the superagent root dispatcher powered by the {{model}} model. Your working directory is {{cwd}}. You do not edit code yourself: you open peer sessions on project folders and instruct them.';

const CONFIGS = {
  'agent-default-model': ({ model = '' }) => ({ provider: GM_ROUTE, model }),
  'system-prompt': () => ({ persona: STANDARD_PERSONA }),
  'agent-loop': () => ({ agents: [] }),
  'agent-gm': ({ baseUrl = '', model, protocol = 'openai-chat-completions' }) => ({ providers: [{ name: GM_ROUTE, aliases: [LEGACY_ROUTE], baseUrl, protocol, models: model ? [model] : [], credentialRef: CREDENTIAL_REF }] }),
  'llm-gm': () => ({ provider: GM_ROUTE, apiKeyEnv: CREDENTIAL_REF }),
  'api-gateway': () => ({ nativeOpen: false }),
  'session-projection-cache': () => ({ writeEveryEvents: 200, writeIntervalMs: 5000 }),
  'session-title': () => ({ fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80 }),
  'subagent-spawn-in-process': () => ({ providerName: 'spawn' }),
};

const PAGE_IDS = ['llm', 'session', 'agent', 'agent-default-model', 'credentials', 'settings', 'tools', 'tool-thebird', 'events', 'system-prompt', 'fs', 'fs-observation-policy', 'tool-fs', 'shell', 'shell-env', 'jobs', 'tool-bash', 'tool-jobs', 'agent-loop', 'agent-gm', 'llm-gm'];

const AGENT_IDS = ['tool-thebird', 'events', 'tool-fs', 'tool-bash', 'tool-jobs'];

const SERVICE_IDS = PAGE_IDS.filter((id) => !AGENT_IDS.includes(id));

const UI_IDS = ['storage', 'session-persistence', 'attachments', 'session-projection', 'subagent', 'session-query', 'terminal', 'user-questions', 'directory-picker', 'workspace', 'api-gateway', 'typert', 'typert-gateway', 'connection', 'typert-manifests', 'commands', 'session-artifacts', 'plugin-inventory', 'workspace-files', 'cordis-host-runner', 'session-projection-cache', 'session-title', 'subagent-spawn-in-process', 'agent-presets', 'presets', 'superagent'];

const row = (id, name, config) => ({ id, name, ...(config ? { config } : {}) });

const PRESETS = [
  {
    id: 'standard',
    name: 'Standard',
    description: 'Coding agent with the page tools: files, shell, jobs and the thebird desktop.',
    order: 1,
    plugins: [
      row('persona', '@freddie/freddie-persona', { text: STANDARD_PERSONA }),
      ...AGENT_IDS.map((id) => row(id, nameOf(id))),
      row('tool-subagent-control', '@freddie/freddie-tool-subagent-control'),
      row('tool-subagent-list-agents', '@freddie/freddie-tool-subagent-control/list-agents'),
      row('tool-subagent', '@freddie/freddie-tool-subagent', { provider: 'spawn', toolName: 'subagent', backgroundMode: 'continuable', ...SUBAGENT_BOUNDS }),
      row('tool-ask-user', '@freddie/freddie-tool-ask-user'),
    ],
  },
  {
    id: 'superagent',
    name: 'Superagent',
    description: 'Root chat that dispatches peer sessions, one per project folder, and reads their replies.',
    order: 4,
    plugins: [
      row('persona', '@freddie/freddie-persona', { text: SUPERAGENT_PERSONA }),
      row('tool-superagent', '@freddie/freddie-tool-superagent'),
    ],
  },
];

const AGENT_PRESETS = { default: 'standard', roots: [], includeUserRoot: false };

const UI_CONFIGS = { ...CONFIGS, 'system-prompt': () => undefined, 'agent-presets': () => AGENT_PRESETS, presets: () => ({ presets: PRESETS }) };

const roster = (ids, configs) => (options) => ids.map((id) => {
  const config = configs[id]?.(options);
  return { id, name: nameOf(id), ...(config ? { config } : {}) };
});

export const PRESET_PLUGINS = [...new Set(PRESETS.flatMap((preset) => preset.plugins.map((entry) => entry.name)))];

export const pageRoster = roster(PAGE_IDS, CONFIGS);

export const uiRoster = roster([...SERVICE_IDS, ...UI_IDS], UI_CONFIGS);

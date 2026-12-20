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

const CONTEXT_WINDOW = 131072;

const PLAN_SECTION = "You are in plan mode. Stay in plan mode until exit_plan_mode succeeds or the user switches the session mode. Imperative language to implement changes means plan the implementation, not execute it. A user's conversational agreement — including an answer confirming something you asked — approves nothing and does not end plan mode; fold the confirmed decision into the plan and submit it through exit_plan_mode.\n\nExplore first. Use non-mutating reads, searches, static analysis, and checks to ground the plan in the actual repository. Do not edit or write files, change configuration, run formatters or code generation that rewrites tracked files, commit, or otherwise carry out the plan. Prefer existing functions and patterns over new machinery.\n\nThe tool catalog stays the same across modes for request-cache stability. These plan-mode rules override any later tool description or guidance that suggests using mutation tools; those tools remain listed to keep the tool catalog unchanged. Do not use todo_write to track this planning phase: it tracks implementation after an approved plan, while the plan itself belongs in exit_plan_mode.\n\nResolve discoverable facts by inspection. Use ask_user_question only for user-owned choices or material ambiguity that inspection cannot answer. Do not ask the user where code lives or how current behavior works when you can find out.\n\nMake the plan decision-complete: state the goal and success criteria; group implementation changes by subsystem; identify public API, schema, and data-flow changes; cover edge cases, failure modes, tests, acceptance criteria, and explicit assumptions. Keep it concise enough to review but detailed enough that another engineer can implement it without making design decisions.\n\nWhen ready, call exit_plan_mode with the complete plan markdown, starting with a # title. Make exit_plan_mode the only and final tool call in that assistant response: it presents the plan for approval, and implementation begins only in a later step after approval. Do not paste the final plan as a plain reply or ask \"should I proceed?\" through prose or ask_user_question. If review rejects it, incorporate the feedback and present again. If the review channel is unavailable or aborted, stay in plan mode and ask the user to switch modes manually; do not proceed with implementation.\n";

const CONFIGS = {
  'agent-default-model': ({ model = '' }) => ({ provider: GM_ROUTE, model }),
  'system-prompt': () => ({ persona: STANDARD_PERSONA }),
  'agent-loop': () => ({ agents: [] }),
  'agent-gm': ({ baseUrl = '', model, protocol = 'openai-chat-completions' }) => ({ providers: [{ name: GM_ROUTE, aliases: [LEGACY_ROUTE], baseUrl, protocol, models: model ? [model] : [], credentialRef: CREDENTIAL_REF }] }),
  'llm-gm': () => ({ provider: GM_ROUTE, apiKeyEnv: CREDENTIAL_REF, defaultContextWindow: CONTEXT_WINDOW }),
  'api-gateway': () => ({ nativeOpen: false }),
  'session-projection-cache': () => ({ writeEveryEvents: 200, writeIntervalMs: 5000 }),
  'session-title': () => ({ fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80 }),
  'subagent-spawn-in-process': () => ({ providerName: 'spawn' }),
};

const PAGE_IDS = ['llm', 'session', 'agent', 'agent-default-model', 'credentials', 'settings', 'tools', 'tool-thebird', 'events', 'system-prompt', 'fs', 'fs-observation-policy', 'tool-fs', 'shell', 'shell-env', 'jobs', 'tool-bash', 'tool-jobs', 'agent-loop', 'agent-gm', 'llm-gm'];

const AGENT_IDS = ['tool-thebird', 'events', 'tool-fs', 'tool-bash', 'tool-jobs'];

const SERVICE_IDS = PAGE_IDS.filter((id) => !AGENT_IDS.includes(id));

const UI_IDS = ['storage', 'session-persistence', 'attachments', 'session-projection', 'subagent', 'session-query', 'terminal', 'user-questions', 'directory-picker', 'workspace', 'api-gateway', 'typert', 'typert-gateway', 'connection', 'typert-manifests', 'commands', 'session-artifacts', 'plugin-inventory', 'workspace-files', 'token-meter', 'cordis-host-runner', 'session-projection-cache', 'session-title', 'subagent-spawn-in-process', 'agent-presets', 'presets', 'superagent'];

const row = (id, name, config) => ({ id, name, ...(config ? { config } : {}) });

const group = (id, isolate, rows) => ({ id, name: 'cordis:group', group: true, isolate, config: rows });

const leaves = (rows) => rows.flatMap((entry) => (entry.group ? leaves(entry.config) : [entry]));

const PRESETS = [
  {
    id: 'standard',
    name: 'Standard',
    description: 'Coding agent with the page tools: files, shell, jobs and the thebird desktop.',
    order: 1,
    plugins: [
      row('persona', '@freddie/freddie-persona', { text: STANDARD_PERSONA }),
      row('agent-instructions', '@freddie/freddie-agent-instructions', { maxBytes: 65536 }),
      ...AGENT_IDS.map((id) => row(id, nameOf(id))),
      row('tool-subagent-control', '@freddie/freddie-tool-subagent-control'),
      row('tool-subagent-list-agents', '@freddie/freddie-tool-subagent-control/list-agents'),
      row('tool-subagent', '@freddie/freddie-tool-subagent', { provider: 'spawn', toolName: 'subagent', backgroundMode: 'continuable', ...SUBAGENT_BOUNDS }),
      row('tool-ask-user', '@freddie/freddie-tool-ask-user'),
      row('tool-todo', '@freddie/freddie-tool-todo', { allowParallelInProgress: true }),
      group('planning', { planMode: true }, [row('plan-mode', '@freddie/freddie-plan-mode', { section: PLAN_SECTION })]),
      group('compaction', { compaction: true, toolResultPruner: true }, [
        row('compaction-basic', '@freddie/freddie-compaction-basic'),
        row('command-compact', '@freddie/freddie-command-compact'),
        row('tool-result-pruner', '@freddie/freddie-compaction-tool-result-pruner', { thresholdChars: 8192, headChars: 4096, tailChars: 1024 }),
      ]),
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

export const PRESET_PLUGINS = [...new Set(PRESETS.flatMap((preset) => leaves(preset.plugins).map((entry) => entry.name)))];

export const pageRoster = roster(PAGE_IDS, CONFIGS);

export const uiRoster = roster([...SERVICE_IDS, ...UI_IDS], UI_CONFIGS);

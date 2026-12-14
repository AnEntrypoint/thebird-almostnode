export const PAGE_PLUGINS = {
  '@thebird/freddie-credentials': 'PageCredentials',
  '@thebird/freddie-fs': 'ThebirdFileSystem',
  '@thebird/freddie-shell': 'ThebirdShell',
};

export const pageRoster = ({ provider, baseUrl, model, protocol = 'openai-chat-completions', credentialRef = 'THEBIRD_GM_API_KEY' }) => [
  { id: 'llm', name: '@freddie/freddie-llm' },
  { id: 'session', name: '@freddie/freddie-session' },
  { id: 'agent', name: '@freddie/freddie-agent' },
  { id: 'agent-default-model', name: '@freddie/freddie-agent-default-model', config: { provider, model } },
  { id: 'credentials', name: '@thebird/freddie-credentials' },
  { id: 'tools', name: '@freddie/freddie-tools' },
  { id: 'system-prompt', name: '@freddie/freddie-system-prompt', config: { persona: 'You are a coding agent powered by the {{model}} model. Your working directory is {{cwd}}.' } },
  { id: 'fs', name: '@thebird/freddie-fs' },
  { id: 'fs-observation-policy', name: '@freddie/freddie-fs-observation-policy' },
  { id: 'tool-fs', name: '@freddie/freddie-tool-fs' },
  { id: 'shell', name: '@thebird/freddie-shell' },
  { id: 'shell-env', name: '@freddie/freddie-shell-env' },
  { id: 'tool-bash', name: '@freddie/freddie-tool-bash' },
  { id: 'agent-loop', name: '@freddie/freddie-agent-loop', config: { agents: [] } },
  { id: 'agent-gm', name: '@freddie/freddie-agent-gm', config: { providers: [{ name: provider, baseUrl, protocol, models: [model], credentialRef }] } },
];

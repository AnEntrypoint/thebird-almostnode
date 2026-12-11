import { Agent } from './vendor/pi/pi.js';
import { modelLabel, piSettings, requireApiKey, resolveModel } from './pi-model.js';
import { THEBIRD_PI_SYSTEM_PROMPT } from './pi-prompt.js';
import { createPiHostTools } from './pi-host-tools.js';
import { createSessionStore } from './pi-session.js';
import { publishPiStatus } from './pi-status.js';

export const assistantText = (message) => {
  if (!message || message.role !== 'assistant') return '';
  const parts = Array.isArray(message.content) ? message.content : [];
  return parts.filter((part) => part.type === 'text').map((part) => part.text).join('').trim();
};

export const lastAssistant = (messages) => [...messages].reverse().find((message) => message.role === 'assistant');

const failureOf = (message) => {
  if (message?.stopReason === 'error') return new Error(message.errorMessage || 'the model request failed');
  if (message?.stopReason === 'aborted') return Object.assign(new Error('cancelled'), { cancelled: true });
  return null;
};

export const createPiSession = async ({ host, settings = piSettings(), resume = null, onEvent = () => {}, tools } = {}) => {
  requireApiKey(settings);
  const store = createSessionStore(host);
  const record = resume === null ? null : resume === 'latest' ? await store.latest().then((entry) => (entry ? store.load(entry.id) : null)) : await store.load(resume);
  let id = record?.id ?? store.newId();
  const model = resolveModel(settings);
  const apiKey = settings.apiKey;
  const agent = new Agent({
    initialState: {
      systemPrompt: THEBIRD_PI_SYSTEM_PROMPT,
      model,
      thinkingLevel: settings.thinking,
      tools: tools ?? createPiHostTools(host),
      messages: record?.messages ?? [],
    },
    getApiKey: () => apiKey,
    sessionId: id,
  });
  const unsubscribe = agent.subscribe((event) => {
    if (event.type === 'agent_start') publishPiStatus({ state: 'running', activity: 'thinking', model: modelLabel(agent.state.model) });
    else if (event.type === 'tool_execution_start') publishPiStatus({ activity: event.toolName });
    else if (event.type === 'agent_end') publishPiStatus({ state: 'idle', activity: null, turns: agent.state.messages.filter((message) => message.role === 'user').length });
    onEvent(event);
  });
  const save = () => store.save({ id, model: modelLabel(agent.state.model), messages: agent.state.messages });
  publishPiStatus({ state: 'idle', model: modelLabel(model), exitCode: null });
  return {
    get id() {
      return id;
    },
    agent,
    store,
    resumed: record !== null,
    model: () => agent.state.model,
    async prompt(text) {
      const before = agent.state.messages.length;
      await agent.prompt(text);
      await save().catch(() => {});
      const added = agent.state.messages.slice(before);
      const failure = failureOf(lastAssistant(added));
      if (failure) throw failure;
      return assistantText(lastAssistant(added));
    },
    abort: () => agent.abort(),
    reset() {
      id = store.newId();
      agent.sessionId = id;
      agent.state.messages = [];
    },
    async resumeSession(next) {
      const loaded = await store.load(next);
      id = loaded.id;
      agent.sessionId = id;
      agent.state.messages = loaded.messages;
      return loaded;
    },
    setModel(next) {
      agent.state.model = next;
      publishPiStatus({ model: modelLabel(next) });
    },
    setThinking(level) {
      agent.state.thinkingLevel = level;
    },
    close() {
      unsubscribe();
      agent.abort();
    },
  };
};

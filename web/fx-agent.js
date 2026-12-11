import { createFxEngine } from './fx-engine.js';
import { fxSettings, modelLabel, requireApiKey } from './fx-provider.js';
import { THEBIRD_FX_SYSTEM_PROMPT } from './fx-capabilities.js';
import { createFxHostTools } from './fx-host-tools.js';
import { createInstructionContext } from './fx-instructions.js';
import { createSessionStore } from './fx-session.js';
import { publishFxStatus } from './fx-status.js';

export const lastAssistantText = (messages) => {
  const last = [...messages].reverse().find((message) => message.role === 'assistant' && message.text);
  return last ? last.text.trim() : '';
};

const engineOptions = (settings, tools, instructions, extra = {}) => {
  const provider = settings.baseUrl || settings.provider ? { name: settings.providerName || 'custom', baseUrl: settings.baseUrl, protocol: settings.protocol, models: settings.models } : undefined;
  return {
    apiKey: settings.apiKey,
    model: { id: settings.model || undefined, effort: settings.effort },
    instructions: THEBIRD_FX_SYSTEM_PROMPT,
    tools,
    contextMessages: () => instructions.contextMessages(),
    afterTools: (calls) => instructions.scopedRules(calls),
    ...(provider && provider.baseUrl ? { gatewayChatUrl: provider.baseUrl, provider } : {}),
    ...extra,
  };
};

export const createFxSession = async ({ host, settings = fxSettings(), resume = null, onEvent = () => {}, tools, interactive = true, permissionMode = 'yolo' } = {}) => {
  requireApiKey(settings);
  const store = createSessionStore(host);
  const record = resume === null ? null : resume === 'latest' ? await store.latest().then((entry) => (entry ? store.load(entry.id) : null)) : await store.load(resume);
  const hostTools = tools ?? createFxHostTools(interactive ? host : { ...host, ask: undefined });
  let id = record?.id ?? store.newId();
  let current = { ...settings };
  const freshInstructions = () => createInstructionContext({ fsOp: host?.fsOp, localState: host?.localState, interactive, permissionMode });
  let instructions = freshInstructions();
  const build = (messages) => {
    const next = createFxEngine(engineOptions(current, hostTools, instructions, { sessionId: id }));
    next.setMessages(messages);
    return next;
  };
  let engine = build(record?.messages ?? []);
  publishFxStatus({ state: 'idle', model: modelLabel(engine.provider), exitCode: null });
  const save = () => store.save({ id, model: modelLabel(engine.provider), messages: engine.messages });
  let active = null;
  return {
    get id() {
      return id;
    },
    engine,
    store,
    resumed: record !== null,
    model: () => engine.provider,
    effort: () => current.effort,
    tools: () => hostTools,
    messageCount: () => engine.messages.length,
    async prompt(text) {
      const before = engine.messages.length;
      publishFxStatus({ state: 'running', activity: 'thinking', model: modelLabel(engine.provider) });
      const turn = engine.prompt(text);
      active = turn;
      let failure = null;
      try {
        for await (const event of turn) {
          if (event.type === 'tool_start') publishFxStatus({ activity: event.name });
          onEvent(event);
        }
        const result = await turn.result;
        onEvent({ type: 'turn_end', stopReason: result.stopReason, usage: result.usage });
        if (result.stopReason === 'cancelled') failure = Object.assign(new Error('cancelled'), { cancelled: true });
        else if (result.stopReason === 'refused') failure = new Error('the model refused the request');
      } catch (error) {
        failure = error;
      } finally {
        active = null;
        publishFxStatus({ state: 'idle', activity: null, turns: engine.messages.filter((message) => message.role === 'user').length });
        await save().catch(() => {});
      }
      if (failure) throw failure;
      return lastAssistantText(engine.messages.slice(before));
    },
    abort: () => active?.cancel(),
    steer: (text) => active?.steer(text),
    reset() {
      id = store.newId();
      instructions = freshInstructions();
      engine = build([]);
      this.engine = engine;
    },
    async resumeSession(next) {
      const loaded = await store.load(next);
      id = loaded.id;
      instructions = freshInstructions();
      engine = build(loaded.messages);
      this.engine = engine;
      return loaded;
    },
    setModel(name) {
      current = { ...current, model: name };
      engine = build(engine.messages);
      this.engine = engine;
      publishFxStatus({ model: modelLabel(engine.provider) });
    },
    setEffort(level) {
      current = { ...current, effort: level };
      engine = build(engine.messages);
      this.engine = engine;
    },
    close() {
      active?.cancel();
      engine.close();
    },
  };
};

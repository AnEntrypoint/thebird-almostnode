export const DEFAULT_MODEL = 'anthropic/claude-haiku-4.5';
export const GATEWAY_CHAT_URL = 'https://ai-gateway.vercel.sh/v1/chat/completions';
export const GATEWAY_MODELS_URL = 'https://ai-gateway.vercel.sh/coding-agent/v1/models';
export const EFFORTS = ['default', 'low', 'medium', 'high', 'xhigh'];

const PROTOCOLS = { 'openai-chat-completions': '/chat/completions', 'anthropic-messages': '/messages' };
const GATEWAY_HOSTS = new Set(['ai-gateway.vercel.sh']);
const MAX_OUTPUT_TOKENS = 16384;
const RETRY_BASE_DELAY_MS = 150;
const RETRY_AFTER_MAX_MS = 5000;
const MAX_ATTEMPTS = 3;

const isRetryableStatus = (status) => status === 429 || (status >= 500 && status <= 599 && status !== 501 && status !== 505);

const retryDelayMs = (response, attempt) => {
  const raw = response.headers.get('retry-after')?.trim() ?? '';
  if (/^\d+$/.test(raw)) return Math.min(Number(raw) * 1000, RETRY_AFTER_MAX_MS);
  return attempt * RETRY_BASE_DELAY_MS;
};

export const fxSettings = (value = globalThis.THEBIRD_FX) => {
  const source = value && typeof value === 'object' ? value : {};
  const text = (field) => (typeof source[field] === 'string' ? source[field] : '');
  const provider = source.provider && typeof source.provider === 'object' ? source.provider : null;
  return {
    apiKey: text('apiKey'),
    model: text('model'),
    provider,
    providerName: provider ? provider.name : text('provider'),
    baseUrl: provider ? provider.baseUrl ?? '' : text('baseUrl') || text('gatewayChatUrl'),
    protocol: provider?.protocol ?? (text('protocol') || 'openai-chat-completions'),
    models: provider?.models ?? {},
    effort: text('effort') || (source.thinking && source.thinking !== 'off' ? String(source.thinking) : 'default'),
    sessionDir: source.sessionDir,
  };
};

const isGatewayUrl = (url) => {
  try {
    const parsed = new URL(url);
    return GATEWAY_HOSTS.has(parsed.hostname) || /\/v[34]\/ai\/language-model$/.test(parsed.pathname);
  } catch {
    return false;
  }
};

export const resolveProvider = (settings = fxSettings()) => {
  const custom = settings.baseUrl !== '' && !isGatewayUrl(settings.baseUrl);
  const protocol = custom ? settings.protocol : 'openai-chat-completions';
  if (!PROTOCOLS[protocol]) throw new Error(`fx: unknown provider protocol "${protocol}"; use openai-chat-completions or anthropic-messages`);
  const model = settings.model || DEFAULT_MODEL;
  if (!custom) return { name: 'gateway', protocol, endpoint: GATEWAY_CHAT_URL, model, models: {}, custom: false };
  const base = settings.baseUrl.replace(/\/+$/, '').replace(/\/(chat\/completions|messages)$/, '');
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new Error('fx: the provider baseUrl must be an absolute URL');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('fx: the provider baseUrl must use https, or http on localhost');
  return { name: settings.providerName || 'custom', protocol, endpoint: `${base}${PROTOCOLS[protocol]}`, model, models: settings.models, custom: true };
};

export const modelLabel = (provider) => `${provider.name}/${provider.model}`;

export const requireApiKey = (settings, provider = resolveProvider(settings)) => {
  if (!settings.apiKey && !provider.custom) throw new Error('fx needs an API key: open Settings and save one, or set window.THEBIRD_FX = { apiKey, model, baseUrl }');
  return settings.apiKey;
};

const requestHeaders = (provider, apiKey) => {
  const headers = { 'content-type': 'application/json' };
  if (provider.protocol === 'anthropic-messages') {
    if (apiKey) headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
  } else if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  return headers;
};

const toolsOf = (tools, protocol) => tools.map((tool) => (protocol === 'anthropic-messages'
  ? { name: tool.name, description: tool.description, input_schema: tool.inputSchema }
  : { type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.inputSchema } }));

const PORTABLE_ID = /^[A-Za-z0-9_-]{1,64}$/;

const portableId = (id) => {
  if (PORTABLE_ID.test(id)) return id;
  let high = 0x811c9dc5;
  let low = 0x01000193;
  for (let at = 0; at < id.length; at++) {
    high = Math.imul(high ^ id.charCodeAt(at), 16777619) >>> 0;
    low = Math.imul(low + id.charCodeAt(at), 2246822519) >>> 0;
  }
  return `call_${high.toString(16).padStart(8, '0')}${low.toString(16).padStart(8, '0')}`;
};

const argumentsOf = (text) => {
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { __invalid: text };
  }
};

const chatMessages = (system, messages) => {
  const out = system ? [{ role: 'system', content: system }] : [];
  for (const message of messages) {
    if (message.role === 'user') out.push({ role: 'user', content: message.content });
    else if (message.role === 'assistant') {
      const calls = message.toolCalls ?? [];
      out.push({
        role: 'assistant',
        content: message.text || null,
        ...(calls.length ? { tool_calls: calls.map((call) => ({ id: portableId(call.id), type: 'function', function: { name: call.name, arguments: JSON.stringify(call.input ?? {}) } })) } : {}),
      });
    } else out.push({ role: 'tool', tool_call_id: portableId(message.id), content: message.content });
  }
  return out;
};

const anthropicMessages = (messages) => {
  const out = [];
  const push = (role, block) => {
    const last = out.at(-1);
    if (last && last.role === role) last.content.push(block);
    else out.push({ role, content: [block] });
  };
  for (const message of messages) {
    if (message.role === 'user') push('user', { type: 'text', text: message.content });
    else if (message.role === 'assistant') {
      if (message.text) push('assistant', { type: 'text', text: message.text });
      for (const call of message.toolCalls ?? []) push('assistant', { type: 'tool_use', id: portableId(call.id), name: call.name, input: call.input ?? {} });
    } else push('user', { type: 'tool_result', tool_use_id: portableId(message.id), content: message.content, ...(message.isError ? { is_error: true } : {}) });
  }
  return out;
};

const effortOf = (effort) => (effort && effort !== 'default' ? effort : null);

export const requestBody = ({ provider, system, messages, tools, effort }) => {
  if (provider.protocol === 'anthropic-messages') {
    const limit = provider.models[provider.model]?.maxOutputTokens ?? MAX_OUTPUT_TOKENS;
    return { model: provider.model, max_tokens: limit, system, messages: anthropicMessages(messages), ...(tools.length ? { tools: toolsOf(tools, provider.protocol) } : {}), stream: true };
  }
  const level = effortOf(effort);
  return {
    model: provider.model,
    messages: chatMessages(system, messages),
    ...(tools.length ? { tools: toolsOf(tools, provider.protocol), tool_choice: 'auto' } : {}),
    ...(provider.models[provider.model]?.maxOutputTokens ? { max_tokens: provider.models[provider.model].maxOutputTokens } : {}),
    ...(level ? { reasoning_effort: level } : {}),
    stream: true,
    stream_options: { include_usage: true },
  };
};

async function* sseEvents(body, signal) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const onAbort = () => reader.cancel().catch(() => {});
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let at = buffer.search(/\r?\n\r?\n/);
      while (at !== -1) {
        const block = buffer.slice(0, at);
        buffer = buffer.slice(at + (buffer[at] === '\r' ? 4 : 2));
        const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
        if (data) yield data;
        at = buffer.search(/\r?\n\r?\n/);
      }
    }
    if (buffer.trim().startsWith('data:')) yield buffer.trim().slice(5).trimStart();
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

const FINISH = { stop: 'end_turn', tool_calls: 'end_turn', function_call: 'end_turn', length: 'max_output_tokens', content_filter: 'refused', end_turn: 'end_turn', tool_use: 'end_turn', max_tokens: 'max_output_tokens', refusal: 'refused', stop_sequence: 'end_turn' };

const usageOf = (raw) => (raw ? {
  inputTokens: raw.prompt_tokens ?? raw.input_tokens,
  outputTokens: raw.completion_tokens ?? raw.output_tokens,
  cacheReadTokens: raw.prompt_tokens_details?.cached_tokens ?? raw.cache_read_input_tokens,
  cacheWriteTokens: raw.cache_creation_input_tokens,
  reasoningTokens: raw.completion_tokens_details?.reasoning_tokens,
} : {});

const readChat = async (events, onDelta) => {
  const out = { text: '', toolCalls: [], finishReason: null, usage: {} };
  const partial = [];
  for await (const data of events) {
    if (data === '[DONE]') break;
    let chunk;
    try {
      chunk = JSON.parse(data);
    } catch {
      continue;
    }
    if (chunk.error) throw new Error(chunk.error.message ?? JSON.stringify(chunk.error));
    if (chunk.usage) out.usage = usageOf(chunk.usage);
    const choice = chunk.choices?.[0];
    if (!choice) continue;
    const delta = choice.delta ?? {};
    const reasoning = delta.reasoning_content ?? delta.reasoning;
    if (typeof reasoning === 'string' && reasoning) onDelta({ type: 'reasoning_delta', delta: reasoning });
    if (typeof delta.content === 'string' && delta.content) {
      out.text += delta.content;
      onDelta({ type: 'text_delta', delta: delta.content });
    }
    for (const call of delta.tool_calls ?? []) {
      const slot = partial[call.index ?? 0] ??= { id: '', name: '', arguments: '' };
      if (call.id) slot.id = call.id;
      if (call.function?.name) slot.name += call.function.name;
      if (call.function?.arguments) slot.arguments += call.function.arguments;
    }
    if (choice.finish_reason) out.finishReason = choice.finish_reason;
  }
  out.toolCalls = partial.filter(Boolean).map((slot, index) => ({ id: slot.id || `call_${Date.now().toString(36)}_${index}`, name: slot.name, input: argumentsOf(slot.arguments) }));
  return out;
};

const readMessages = async (events, onDelta) => {
  const out = { text: '', toolCalls: [], finishReason: null, usage: {} };
  const blocks = [];
  for await (const data of events) {
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      continue;
    }
    if (event.type === 'error') throw new Error(event.error?.message ?? 'the model request failed');
    if (event.type === 'message_start') out.usage = usageOf(event.message?.usage);
    else if (event.type === 'content_block_start') blocks[event.index] = { type: event.content_block.type, id: event.content_block.id, name: event.content_block.name, json: '' };
    else if (event.type === 'content_block_delta') {
      const delta = event.delta;
      if (delta.type === 'text_delta') {
        out.text += delta.text;
        onDelta({ type: 'text_delta', delta: delta.text });
      } else if (delta.type === 'thinking_delta') onDelta({ type: 'reasoning_delta', delta: delta.thinking });
      else if (delta.type === 'input_json_delta' && blocks[event.index]) blocks[event.index].json += delta.partial_json;
    } else if (event.type === 'message_delta') {
      if (event.delta?.stop_reason) out.finishReason = event.delta.stop_reason;
      out.usage = { ...out.usage, ...usageOf(event.usage) };
    }
  }
  out.toolCalls = blocks.filter((block) => block?.type === 'tool_use').map((block) => ({ id: block.id, name: block.name, input: argumentsOf(block.json) }));
  return out;
};

const redact = (text, apiKey) => (apiKey ? String(text).split(apiKey).join('[key]') : String(text));

const sleep = (ms, signal) => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => {
    clearTimeout(timer);
    resolve();
  }, { once: true });
});

export const callModel = async ({ provider, apiKey, system, messages, tools, effort, fetch: transport = globalThis.fetch.bind(globalThis), signal, onDelta = () => {}, onEvent = () => {} }) => {
  const body = JSON.stringify(requestBody({ provider, system, messages, tools, effort }));
  let failure = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const started = performance.now();
    onEvent({ type: 'transport.start', attempt, method: 'POST', endpoint: provider.endpoint, model: provider.model, timestamp: started });
    let response;
    try {
      response = await transport(provider.endpoint, { method: 'POST', headers: requestHeaders(provider, apiKey), body, signal });
    } catch (error) {
      if (signal?.aborted) throw error;
      failure = new Error(`${redact(error?.message ?? error, apiKey)}: could not read a response from ${new URL(provider.endpoint).host}; a rejected key or an unknown model can look like this, because that host sends no CORS headers on an error. Check the API key, the model and the Base URL in Settings`);
      onEvent({ type: 'transport.error', attempt, elapsedMs: Math.round(performance.now() - started), error: failure.message, timestamp: performance.now() });
      if (attempt < MAX_ATTEMPTS) {
        onEvent({ type: 'transport.retry', attempt, nextAttempt: attempt + 1, elapsedMs: Math.round(performance.now() - started), error: failure.message, timestamp: performance.now() });
        await sleep(attempt * RETRY_BASE_DELAY_MS, signal);
        continue;
      }
      throw failure;
    }
    onEvent({ type: 'transport.response', attempt, status: response.status, elapsedMs: Math.round(performance.now() - started), requestId: response.headers.get('x-request-id'), generationId: null, model: provider.model, provider: provider.name, timestamp: performance.now() });
    if (!response.ok) {
      const detail = redact((await response.text().catch(() => '')).slice(0, 400), apiKey);
      failure = new Error(`${provider.name} answered HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
      failure.status = response.status;
      if (isRetryableStatus(response.status) && attempt < MAX_ATTEMPTS) {
        onEvent({ type: 'transport.retry', attempt, nextAttempt: attempt + 1, elapsedMs: Math.round(performance.now() - started), error: failure.message, timestamp: performance.now() });
        await sleep(retryDelayMs(response, attempt), signal);
        continue;
      }
      throw failure;
    }
    if (!response.body) throw new Error(`${provider.name} sent no response body`);
    const events = sseEvents(response.body, signal);
    const result = provider.protocol === 'anthropic-messages' ? await readMessages(events, onDelta) : await readChat(events, onDelta);
    return { ...result, stopReason: FINISH[result.finishReason] ?? 'end_turn' };
  }
  throw failure ?? new Error('the model request failed');
};

export const listModels = async ({ apiKey, fetch: transport = globalThis.fetch.bind(globalThis) } = {}) => {
  const response = await transport(GATEWAY_MODELS_URL, { headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {} });
  if (!response.ok) throw new Error(`the model catalog answered HTTP ${response.status}`);
  const reply = await response.json();
  return Array.isArray(reply) ? reply : reply.data ?? [];
};

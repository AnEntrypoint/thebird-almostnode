import { DEFAULT_MODEL, providerOf } from '../fx-provider.js';

const chatUrl = (config) => {
  const provider = providerOf(config);
  if (provider) return `${provider.baseUrl}/chat/completions`;
  if (config.gatewayChatUrl) return config.gatewayChatUrl;
  throw new Error('agent needs window.THEBIRD_FX with apiKey and gatewayChatUrl or provider');
};

const failure = async (response) => new Error(`provider ${response.status}: ${(await response.text().catch(() => '')).slice(0, 300)}`);

const readStream = async (response, onDelta) => {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  const calls = [];
  const take = (line) => {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let json;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    if (json.error) throw new Error(`provider: ${json.error.message ?? JSON.stringify(json.error)}`);
    const delta = json.choices?.[0]?.delta;
    for (const part of delta?.tool_calls ?? []) {
      const call = (calls[part.index ?? 0] ??= { id: '', name: '', arguments: '' });
      if (part.id) call.id = part.id;
      if (part.function?.name) call.name += part.function.name;
      if (part.function?.arguments) call.arguments += part.function.arguments;
    }
    if (!delta?.content) return;
    text += delta.content;
    onDelta?.(delta.content);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    lines.forEach(take);
  }
  take(buffer + decoder.decode());
  return { text, toolCalls: calls.filter(Boolean).map((call, index) => ({ ...call, id: call.id || `call_${index}` })) };
};

export const createProvider = ({ config = globalThis.THEBIRD_FX ?? {}, fetch: fetchImpl = (...args) => globalThis.fetch(...args), stream = true } = {}) => {
  const url = chatUrl(config);
  const model = config.model || DEFAULT_MODEL;
  const request = (messages, tools, signal, streaming) => fetchImpl(url, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}) },
    body: JSON.stringify({ model, messages, stream: streaming, ...(tools?.length ? { tools: tools.map((tool) => ({ type: 'function', function: tool })), tool_choice: 'auto' } : {}) }),
  });
  const complete = async ({ messages, tools, signal, onDelta }) => {
    let streaming = stream;
    let response = await request(messages, tools, signal, streaming);
    if (!response.ok && streaming && (response.status === 400 || response.status === 422)) {
      streaming = false;
      response = await request(messages, tools, signal, false);
    }
    if (!response.ok) throw await failure(response);
    if (streaming && response.body && (response.headers.get('content-type') ?? '').includes('text/event-stream')) return readStream(response, onDelta);
    const json = await response.json();
    if (json.error) throw new Error(`provider: ${json.error.message ?? JSON.stringify(json.error)}`);
    const message = json.choices?.[0]?.message ?? {};
    const content = message.content ?? '';
    const text = Array.isArray(content) ? content.map((part) => part.text ?? '').join('') : content;
    if (text) onDelta?.(text);
    const toolCalls = (message.tool_calls ?? []).map((call, index) => ({ id: call.id || `call_${index}`, name: call.function?.name ?? '', arguments: call.function?.arguments ?? '' }));
    return { text, toolCalls };
  };
  return { model, complete };
};

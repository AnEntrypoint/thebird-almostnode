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
    const delta = json.choices?.[0]?.delta?.content;
    if (!delta) return;
    text += delta;
    onDelta?.(delta);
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
  return text;
};

export const createProvider = ({ config = globalThis.THEBIRD_FX ?? {}, fetch: fetchImpl = (...args) => globalThis.fetch(...args), stream = true } = {}) => {
  const url = chatUrl(config);
  const model = config.model || DEFAULT_MODEL;
  const request = (messages, signal, streaming) => fetchImpl(url, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}) },
    body: JSON.stringify({ model, messages, stream: streaming }),
  });
  const complete = async ({ messages, signal, onDelta }) => {
    let streaming = stream;
    let response = await request(messages, signal, streaming);
    if (!response.ok && streaming && (response.status === 400 || response.status === 422)) {
      streaming = false;
      response = await request(messages, signal, false);
    }
    if (!response.ok) throw await failure(response);
    if (streaming && response.body && (response.headers.get('content-type') ?? '').includes('text/event-stream')) return readStream(response, onDelta);
    const json = await response.json();
    if (json.error) throw new Error(`provider: ${json.error.message ?? JSON.stringify(json.error)}`);
    const content = json.choices?.[0]?.message?.content ?? '';
    const text = Array.isArray(content) ? content.map((part) => part.text ?? '').join('') : content;
    if (text) onDelta?.(text);
    return text;
  };
  return { model, complete };
};

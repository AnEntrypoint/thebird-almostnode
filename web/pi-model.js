import { getModel, getModels } from './vendor/pi/pi.js';

export const DEFAULT_PROVIDER = 'vercel-ai-gateway';
export const DEFAULT_MODEL = 'anthropic/claude-haiku-4.5';

const CUSTOM_DEFAULTS = { reasoning: false, input: ['text'], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 128000, maxTokens: 16384 };

const trimBase = (url) => String(url).replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '');

const customModel = ({ model, baseUrl, api, name, contextWindow, maxTokens, reasoning }) => ({
  ...CUSTOM_DEFAULTS,
  id: model,
  name: name ?? model,
  api: api ?? 'openai-completions',
  provider: 'custom',
  baseUrl: trimBase(baseUrl),
  ...(contextWindow ? { contextWindow } : {}),
  ...(maxTokens ? { maxTokens } : {}),
  ...(reasoning === undefined ? {} : { reasoning }),
});

export const piSettings = (value = globalThis.THEBIRD_PI) => {
  const source = value && typeof value === 'object' ? value : {};
  return {
    apiKey: typeof source.apiKey === 'string' ? source.apiKey : '',
    model: typeof source.model === 'string' && source.model ? source.model : '',
    provider: typeof source.provider === 'string' ? source.provider : '',
    baseUrl: typeof source.baseUrl === 'string' && source.baseUrl ? source.baseUrl : typeof source.gatewayChatUrl === 'string' ? source.gatewayChatUrl : '',
    api: source.api ?? '',
    thinking: source.thinking ?? 'off',
    sessionDir: source.sessionDir,
  };
};

const isGatewayUrl = (url) => {
  try {
    return new URL(url).hostname === 'ai-gateway.vercel.sh';
  } catch {
    return false;
  }
};

export const resolveModel = (settings = piSettings()) => {
  const id = settings.model || DEFAULT_MODEL;
  if (settings.baseUrl && !isGatewayUrl(settings.baseUrl)) return customModel({ model: id, baseUrl: settings.baseUrl, api: settings.api || undefined });
  const provider = settings.provider || DEFAULT_PROVIDER;
  const known = getModel(provider, id);
  if (known) return known;
  const catalogue = getModels(provider);
  if (catalogue.length === 0) throw new Error(`pi: unknown provider "${provider}"`);
  if (provider === DEFAULT_PROVIDER || settings.provider === '') return { ...catalogue.find((entry) => entry.api === 'anthropic-messages') ?? catalogue[0], id, name: id };
  throw new Error(`pi: provider "${provider}" has no model "${id}"; try one of: ${catalogue.slice(0, 8).map((entry) => entry.id).join(', ')}`);
};

export const modelLabel = (model) => `${model.provider}/${model.id}`;

export const requireApiKey = (settings) => {
  if (!settings.apiKey) throw new Error('pi needs an API key: open Settings and save one, or set window.THEBIRD_PI = { apiKey, model, provider, baseUrl }');
  return settings.apiKey;
};

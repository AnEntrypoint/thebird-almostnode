export const PROVIDERS = [
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', env: 'OPENROUTER_API_KEY', model: 'anthropic/claude-sonnet-5.6' },
  { id: 'anthropic', name: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', env: 'ANTHROPIC_API_KEY', model: 'claude-sonnet-5-6', protocol: 'anthropic-messages' },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', env: 'OPENAI_API_KEY', model: 'gpt-6.2-sol' },
  { id: 'google', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', env: 'GEMINI_API_KEY', model: 'gemini-3.8-flash' },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', env: 'GROQ_API_KEY', model: 'openai/gpt-oss-120b' },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', env: 'DEEPSEEK_API_KEY', model: 'deepseek-v4-pro' },
  { id: 'mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', env: 'MISTRAL_API_KEY', model: 'mistral-large-latest' },
  { id: 'xai', name: 'xAI', baseUrl: 'https://api.x.ai/v1', env: 'XAI_API_KEY', model: 'grok-4.7' },
  { id: 'togetherai', name: 'Together AI', baseUrl: 'https://api.together.xyz/v1', env: 'TOGETHER_API_KEY', model: 'moonshotai/Kimi-K3.1-Pro' },
  { id: 'cerebras', name: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1', env: 'CEREBRAS_API_KEY', model: 'gpt-oss-120b' },
  { id: 'synthetic', name: 'Synthetic', baseUrl: 'https://api.synthetic.new/openai/v1', env: 'SYNTHETIC_API_KEY', model: 'hf:zai-org/GLM-5.3' },
];

export const CUSTOM = 'custom';
export const CHAT_PROTOCOL = 'openai-chat-completions';
export const PROTOCOLS = [CHAT_PROTOCOL, 'anthropic-messages'];
export const OPENCODE_SETTINGS_FILE = '/opt/thebird/opencode.json';

const OPENCODE_PACKAGES = { [CHAT_PROTOCOL]: '@opencode/ai/providers/openai-compatible', 'anthropic-messages': '@opencode/ai/providers/anthropic' };

export const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
};

export const providerOf = (baseUrl) => {
  const origin = originOf(baseUrl);
  return origin ? PROVIDERS.find((provider) => originOf(provider.baseUrl) === origin) : undefined;
};

export const envNameOf = ({ baseUrl, provider: label }) => {
  const known = providerOf(baseUrl);
  if (known) return known.env;
  const name = `${String(label ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^[\d_]+|_+$/g, '')}_API_KEY`;
  return name === '_API_KEY' || PROVIDERS.some((provider) => provider.env === name) ? 'CUSTOM_API_KEY' : name;
};

export const shellEnvOf = (gm = {}, saved = {}) => Object.fromEntries([
  ...PROVIDERS.map(({ env, baseUrl }) => [env, saved[originOf(baseUrl)]?.apiKey]),
  ...(originOf(gm.baseUrl) ? [[envNameOf(gm), gm.apiKey]] : []),
  ['GITHUB_TOKEN', gm.githubToken],
].filter(([, value]) => typeof value === 'string' && value !== ''));

export const opencodeConfigOf = (gm = {}) => {
  const baseURL = String(gm.baseUrl ?? '').replace(/\/+$/, '').replace(/\/(chat\/completions|messages)$/, '');
  const model = String(gm.model ?? '');
  if (!originOf(baseURL) || !model || model === 'auto') return {};
  const known = providerOf(baseURL);
  const id = known?.id ?? CUSTOM;
  const own = known
    ? { ...(baseURL !== known.baseUrl && { settings: { baseURL } }) }
    : { name: gm.provider || new URL(baseURL).host, package: OPENCODE_PACKAGES[gm.protocol || CHAT_PROTOCOL], settings: { baseURL, ...(gm.apiKey && { apiKey: `{env:${envNameOf(gm)}}` }) } };
  return { model: `${id}/${model}`, providers: { [id]: { ...own, models: { [model]: {} } } } };
};

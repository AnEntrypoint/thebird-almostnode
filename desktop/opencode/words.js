export const KEYS = 'OPENROUTER_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY or SYNTHETIC_API_KEY';
export const KEYED = 'OpenRouter, Anthropic, OpenAI and Synthetic accept web pages with a key of your own';
export const ZEN = `opencode's own Zen and Go models refuse web pages: they work only through a relay on your computer (run \`npx --yes github:AnEntrypoint/thebird-almostnode --pair\` there and open the link it prints). ${KEYED}.`;
export const NO_MODEL = `no model can answer yet. Export a key of your own (${KEYS}) and run again, or save one in this browser with \`opencode auth login\`. A model of your own goes in opencode.json.`;

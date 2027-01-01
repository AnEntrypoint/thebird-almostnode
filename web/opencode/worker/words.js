export const KEYS = 'OPENROUTER_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY or SYNTHETIC_API_KEY';
export const KEYED = 'OpenRouter, Anthropic, OpenAI and Synthetic accept web pages with a key of your own';
const BIRDMAN = 'https://github.com/AnEntrypoint/birdman/releases/latest';
export const NEEDS_BIRDMAN = `opencode's free models, Zen and Go accept no web page, so this page reaches them through the Birdman browser extension. Install it (${BIRDMAN}), click its toolbar button on this tab and send again, or pick a model of your own: ${KEYED} (Settings, then /models).`;
export const UNCLICKED_BIRDMAN = "Birdman is installed but not active on this tab: click its toolbar button on this tab and send again, or list this site in Birdman's options.";
export const OLD_BIRDMAN = `opencode's free models need Birdman 0.5.0 or later: update the extension (${BIRDMAN}), reload this page and click its toolbar button.`;
export const NO_MODEL = `no model can answer yet. Save a key in the page's Settings, export one of your own (${KEYS}) and run again, or save one in this browser with \`opencode auth login\`. A model of your own goes in opencode.json.`;

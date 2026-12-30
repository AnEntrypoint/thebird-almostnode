# Model providers, keys and the default model

Settings (bottom right) holds one provider at a time: its name, base URL, key and model. gm, Freddie, opencode and the shell all use it. `web/providers.js` lists the known providers (address, variable name, starting model); Custom takes any server that speaks OpenAI chat completions or Anthropic messages.

- Each provider keeps its own key and model in this browser (`localStorage thebird.gm`). Picking a provider again brings them back. A key is never offered under another provider's address.
- The shell sees every saved key of a listed provider (`OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, ...), the custom key as `<NAME>_API_KEY`, and the optional GitHub token as `GITHUB_TOKEN`. `export` and `unset` in a shell win over Settings. `env` prints them, so anything run in the shell can read them.
- opencode gets the model and, for Custom, the address through `/opt/thebird/opencode.json`, which names the key as `{env:...}` and never holds it. A project's `opencode.json` and `OPENCODE_CONFIG_CONTENT` override it. When nothing names a model, opencode starts with the table's model of a connected provider.
- The model field is the setting to change; an empty one takes the provider's starting model when saved.
- Sign in with OpenRouter (OAuth PKCE, no server): OpenRouter returns to the same page address, which exchanges the code for a key and saves it. In a framed page the sign-in opens in a new tab. Settings saved in one tab or frame reach the others without a reload.

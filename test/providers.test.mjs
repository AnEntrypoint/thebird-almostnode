import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS, envNameOf, opencodeConfigOf, providerOf, shellEnvOf } from '../web/providers.js';

const openrouter = 'https://openrouter.ai/api/v1';

test('a provider is recognised by the origin of its base URL, never by its label', () => {
  assert.equal(providerOf(openrouter).id, 'openrouter');
  assert.equal(providerOf('https://openrouter.ai/api/v1/chat/completions').id, 'openrouter');
  assert.equal(providerOf('https://openrouter.ai.example.com/api/v1'), undefined);
  assert.equal(providerOf(''), undefined);
  assert.equal(envNameOf({ baseUrl: 'https://llm.example.com/v1', provider: 'OpenAI' }), 'CUSTOM_API_KEY');
  assert.equal(envNameOf({ baseUrl: 'https://llm.example.com/v1', provider: 'My lab 2' }), 'MY_LAB_2_API_KEY');
  assert.equal(envNameOf({ baseUrl: 'https://llm.example.com/v1' }), 'CUSTOM_API_KEY');
});

test('every listed provider has a distinct origin, variable and default model', () => {
  for (const field of ['id', 'name', 'env', 'baseUrl']) assert.equal(new Set(PROVIDERS.map((each) => each[field])).size, PROVIDERS.length, field);
  for (const each of PROVIDERS) assert.ok(each.model, each.id);
});

test('the shell variables are every saved provider key, the active key under its own name and the GitHub token', () => {
  const saved = { 'https://api.anthropic.com': { apiKey: 'made-up-anthropic' }, 'https://openrouter.ai': { apiKey: 'made-up-old' } };
  assert.deepEqual(shellEnvOf({ baseUrl: openrouter, apiKey: 'made-up-router', githubToken: 'made-up-github' }, saved), { OPENROUTER_API_KEY: 'made-up-router', ANTHROPIC_API_KEY: 'made-up-anthropic', GITHUB_TOKEN: 'made-up-github' });
  assert.deepEqual(shellEnvOf({ baseUrl: 'http://localhost:11434/v1', provider: 'Local', apiKey: 'made-up-local' }), { LOCAL_API_KEY: 'made-up-local' });
  assert.deepEqual(shellEnvOf({ baseUrl: openrouter, apiKey: '' }), {});
  assert.deepEqual(shellEnvOf(), {});
});

test('the opencode settings name the default model and never carry a key', () => {
  const known = opencodeConfigOf({ baseUrl: openrouter, model: 'anthropic/claude-sonnet-5.6', apiKey: 'made-up-router' });
  assert.deepEqual(known, { model: 'openrouter/anthropic/claude-sonnet-5.6', providers: { openrouter: { models: { 'anthropic/claude-sonnet-5.6': {} } } } });
  const moved = opencodeConfigOf({ baseUrl: 'https://openrouter.ai/other/v1/', model: 'm' });
  assert.deepEqual(moved.providers.openrouter.settings, { baseURL: 'https://openrouter.ai/other/v1' });
  const custom = opencodeConfigOf({ baseUrl: 'https://llm.example.com/v1/chat/completions', provider: 'Lab', model: 'small', apiKey: 'made-up-lab' });
  assert.deepEqual(custom, { model: 'custom/small', providers: { custom: { name: 'Lab', package: '@opencode/ai/providers/openai-compatible', settings: { baseURL: 'https://llm.example.com/v1', apiKey: '{env:LAB_API_KEY}' }, models: { small: {} } } } });
  const anthropic = opencodeConfigOf({ baseUrl: 'http://127.0.0.1:9/v1', protocol: 'anthropic-messages', model: 'm' });
  assert.equal(anthropic.providers.custom.package, '@opencode/ai/providers/anthropic');
  assert.equal('apiKey' in anthropic.providers.custom.settings, false);
  assert.equal(JSON.stringify([known, custom]).includes('made-up'), false);
  assert.deepEqual(opencodeConfigOf({ baseUrl: openrouter, model: 'auto' }), {});
  assert.deepEqual(opencodeConfigOf({ model: 'm' }), {});
  assert.deepEqual(opencodeConfigOf(), {});
});

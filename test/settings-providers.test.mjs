import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyGm, providerFields, providerPresets, restoreGm, workerSettings } from '../web/settings-panel.js';

const memoryStorage = () => {
  const held = new Map();
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => held.set(key, String(value)), removeItem: (key) => held.delete(key) };
};

const withStorage = (run) => () => {
  const before = { gm: globalThis.THEBIRD_GM, storage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage') };
  Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true });
  globalThis.THEBIRD_GM = undefined;
  try {
    restoreGm();
    run();
  } finally {
    globalThis.THEBIRD_GM = before.gm;
    if (before.storage) Object.defineProperty(globalThis, 'localStorage', before.storage);
    else delete globalThis.localStorage;
  }
};

const save = (id, apiKey, extra = {}) => applyGm({ ...providerFields(id), apiKey, ...extra });

test('each provider keeps its own key and model, and switching never offers one provider the key of another', withStorage(() => {
  assert.equal(providerFields('openrouter').model, 'anthropic/claude-sonnet-5.6');
  save('openrouter', 'made-up-router', { model: 'mine/model' });
  const offered = providerFields('anthropic');
  assert.deepEqual([offered.apiKey, offered.model, offered.protocol], ['', 'claude-sonnet-5-6', 'anthropic-messages']);
  assert.equal(providerFields('custom').apiKey, '');
  save('anthropic', 'made-up-anthropic');
  assert.equal(globalThis.THEBIRD_GM.protocol, 'anthropic-messages');
  assert.deepEqual([providerFields('openrouter').apiKey, providerFields('openrouter').model], ['made-up-router', 'mine/model']);
  assert.deepEqual(workerSettings().env, { OPENROUTER_API_KEY: 'made-up-router', ANTHROPIC_API_KEY: 'made-up-anthropic' });
}));

test('a base URL changed on its own brings that provider\'s saved key, or none, never the previous provider\'s', withStorage(() => {
  save('openrouter', 'made-up-router', { model: 'mine/model' });
  applyGm({ baseUrl: 'https://api.openai.com/v1' });
  assert.equal(globalThis.THEBIRD_GM.apiKey, '');
  assert.deepEqual(workerSettings().env, { OPENROUTER_API_KEY: 'made-up-router' });
  applyGm({ baseUrl: 'https://openrouter.ai/api/v1' });
  assert.deepEqual([globalThis.THEBIRD_GM.apiKey, globalThis.THEBIRD_GM.model], ['made-up-router', 'mine/model']);
}));

test('a custom server is offered again after another provider was chosen', withStorage(() => {
  save('custom', 'made-up-lab', { baseUrl: 'https://llm.example.com/v1', provider: 'Lab', model: 'small', protocol: 'anthropic-messages' });
  save('openrouter', 'made-up-router');
  const offered = providerFields('custom');
  assert.deepEqual([offered.baseUrl, offered.provider, offered.protocol, offered.model, offered.apiKey], ['https://llm.example.com/v1', 'Lab', 'anthropic-messages', 'small', 'made-up-lab']);
}));

test('clearing a key forgets it, and a key typed before the base URL is kept', withStorage(() => {
  applyGm({ apiKey: 'made-up-first' });
  applyGm({ baseUrl: 'https://api.openai.com/v1' });
  assert.equal(globalThis.THEBIRD_GM.apiKey, 'made-up-first');
  applyGm({ apiKey: '' });
  assert.deepEqual(workerSettings().env, {});
  assert.equal(providerFields('openai').apiKey, '');
}));

test('the GitHub token and the opencode default model reach the worker, and the masked view shows neither secret', withStorage(() => {
  save('openrouter', 'made-up-router-key', { githubToken: 'made-up-github-token' });
  const { env, opencode } = workerSettings();
  assert.equal(env.GITHUB_TOKEN, 'made-up-github-token');
  assert.equal(opencode.model, 'openrouter/anthropic/claude-sonnet-5.6');
  assert.equal(JSON.stringify(opencode).includes('made-up'), false);
  applyGm({ githubToken: '' });
  assert.equal('GITHUB_TOKEN' in workerSettings().env, false);
}));

test('the presets offered to the desktop carry an address and the remembered or default model, never a key', withStorage(() => {
  save('synthetic', 'made-up-synthetic');
  save('openrouter', 'made-up-router', { model: 'mine/model' });
  const offered = Object.fromEntries(providerPresets().map((preset) => [preset.id, preset]));
  assert.deepEqual(offered.synthetic, { id: 'synthetic', name: 'Synthetic', baseUrl: 'https://api.synthetic.new/openai/v1', model: 'syn:large:vision' });
  assert.equal(offered.openrouter.model, 'mine/model');
  assert.ok(!JSON.stringify(providerPresets()).includes('made-up'));
}));

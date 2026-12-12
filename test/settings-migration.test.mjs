import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };

const { restoreFx, applyFx } = await import('../web/settings-panel.js');

test('a saved gatewayChatUrl becomes the base URL and keeps the key and model', () => {
  store.set('thebird.fx', JSON.stringify({ apiKey: 'k', model: 'syn:small:text', gatewayChatUrl: 'https://llm.example.com/v1/chat/completions' }));
  delete globalThis.THEBIRD_FX;
  const live = restoreFx();
  assert.equal(live.baseUrl, 'https://llm.example.com/v1/chat/completions');
  assert.equal(live.model, 'syn:small:text');
  assert.equal(live.apiKey, 'k');
  assert.equal('gatewayChatUrl' in JSON.parse(store.get('thebird.fx')), false);
});

test('an explicit base URL wins over a saved gatewayChatUrl', () => {
  store.set('thebird.fx', JSON.stringify({ baseUrl: 'https://a.example.com/v1', gatewayChatUrl: 'https://b.example.com/v1' }));
  delete globalThis.THEBIRD_FX;
  assert.equal(restoreFx().baseUrl, 'https://a.example.com/v1');
  assert.equal(applyFx({ model: 'm' }).baseUrl, 'https://a.example.com/v1');
});

test('a URL saved in the provider field becomes the base URL', () => {
  store.set('thebird.fx', JSON.stringify({ apiKey: 'k', model: 'syn:small:text', provider: 'https://api.synthetic.new/openai/v1' }));
  delete globalThis.THEBIRD_FX;
  const live = restoreFx();
  assert.equal(live.baseUrl, 'https://api.synthetic.new/openai/v1');
  assert.equal(live.provider, '');
  assert.equal('provider' in JSON.parse(store.get('thebird.fx')), false);
});

test('saving a URL in the provider field with an empty base URL fills the base URL', () => {
  store.set('thebird.fx', '{}');
  delete globalThis.THEBIRD_FX;
  const live = applyFx({ apiKey: 'k', model: 'm', provider: 'https://llm.example.com/v1', baseUrl: '' });
  assert.equal(live.baseUrl, 'https://llm.example.com/v1');
  assert.equal(live.provider, '');
});

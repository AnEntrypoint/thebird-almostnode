import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restoreGm } from '../web/settings-panel.js';

const memoryStorage = () => {
  const held = new Map();
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => held.set(key, String(value)), removeItem: (key) => held.delete(key) };
};

test('a THEBIRD_GM set with gatewayChatUrl is read as the base URL at boot, so gm and Freddie see a configured provider', () => {
  const before = { gm: globalThis.THEBIRD_GM, storage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage') };
  Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true });
  try {
    globalThis.THEBIRD_GM = { apiKey: 'k', model: 'm', gatewayChatUrl: 'https://gateway.invalid/openai/v1' };
    const settings = restoreGm();
    assert.equal(settings.baseUrl, 'https://gateway.invalid/openai/v1');
    assert.equal(settings.model, 'm');
  } finally {
    globalThis.THEBIRD_GM = before.gm;
    if (before.storage) Object.defineProperty(globalThis, 'localStorage', before.storage);
    else delete globalThis.localStorage;
  }
});

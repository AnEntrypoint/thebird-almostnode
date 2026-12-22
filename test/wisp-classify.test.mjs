import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, defaultPolicy, permitted } from '../src/wisp.js';

const CASES = {
  '127.0.0.1': 'loopback',
  '::1': 'loopback',
  '0:0:0:0:0:0:0:1': 'loopback',
  '::0001': 'loopback',
  '::ffff:127.0.0.1': 'loopback',
  '::ffff:7f00:1': 'loopback',
  '::FFFF:7F00:1': 'loopback',
  '0:0:0:0:0:ffff:7f00:1': 'loopback',
  '::ffff:0a00:1': 'private',
  '::ffff:c0a8:101': 'private',
  'fd00::1': 'private',
  'fe80::1%eth0': 'link-local',
  '::': 'unspecified',
  '0::': 'unspecified',
  '192.0.0.192': 'reserved',
  '198.18.0.1': 'reserved',
  '239.1.1.1': 'reserved',
  '255.255.255.255': 'reserved',
  '::127.0.0.1': 'reserved',
  '64:ff9b::7f00:1': 'loopback',
  '64:ff9b::a00:1': 'private',
  '64:ff9b::808:808': 'public',
  '2002:7f00:1::': 'reserved',
  'ff02::1': 'reserved',
  '::ffff:0808:0808': 'public',
  '8.8.8.8': 'public',
  '2606:4700:4700::1111': 'public',
};

test('every spelling of a loopback, private or unspecified address is classified as such, so the default policy refuses it', () => {
  for (const [address, kind] of Object.entries(CASES)) {
    assert.equal(classify(address), kind, address);
    assert.equal(permitted(kind, defaultPolicy({}), 80), kind === 'public', address);
  }
});

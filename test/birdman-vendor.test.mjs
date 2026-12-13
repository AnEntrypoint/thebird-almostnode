import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const dir = new URL('../web/vendor/birdman/', import.meta.url);
const client = readFileSync(new URL('client.js', dir), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));

test('the vendored client matches its manifest', () => {
  assert.equal(createHash('sha256').update(client).digest('hex'), manifest.client.sha256);
});

test('the manifest names the Birdman release the client came from', () => {
  assert.match(manifest.release, /^v\d+\.\d+\.\d+$/);
});

test('the worker client accepts messages relayed by the page, which carry no source', () => {
  assert.match(client, /globalThis\.window && event\.source !== pageWindow/);
  assert.doesNotMatch(client, /event\.source !== globalThis\) return/);
});

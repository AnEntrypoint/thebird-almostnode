import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { parse } from '../../web/vendor/acorn.mjs';
import { SITE } from './harness.mjs';

const isWasm = (bytes) => bytes.subarray(0, 4).toString('latin1') === '\0asm';

const failure = (text) => {
  let message = null;
  for (const sourceType of ['module', 'script']) {
    try {
      parse(text, { ecmaVersion: 2025, sourceType, allowHashBang: true });
      return null;
    } catch (error) {
      message ??= error.message;
    }
  }
  return message;
};

test('no script of the built site needs syntax newer than ES2025', () => {
  const files = readdirSync(SITE, { recursive: true }).map((name) => join(SITE, name)).filter((file) => /\.(m?js|gzip)$/.test(file) && statSync(file).isFile());
  assert.ok(files.length, 'no built site at ' + SITE);
  const newer = files.flatMap((file) => {
    const bytes = file.endsWith('.gzip') ? gunzipSync(readFileSync(file)) : readFileSync(file);
    const message = isWasm(bytes) ? null : failure(bytes.toString('utf8'));
    return message ? [relative(SITE, file) + ': ' + message] : [];
  });
  assert.deepEqual(newer, []);
});

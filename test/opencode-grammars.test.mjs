import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { grammars, languages } = JSON.parse(readFileSync(new URL('../scripts/opentui-wasm/source.json', import.meta.url), 'utf8'));
const parser = (filetype) => `tree-sitter-${filetype}.wasm`;

test('every highlighted language has a pinned parser and pinned queries, and every pin is used', () => {
  const used = Object.entries(languages).flatMap(([filetype, { highlights }]) => [parser(filetype), ...highlights]);
  assert.deepEqual(used.filter((name) => !grammars[name]), []);
  assert.deepEqual(Object.keys(grammars).filter((name) => !used.includes(name)), []);
  for (const [name, { url, sha256 }] of Object.entries(grammars)) {
    assert.match(url, /^https:\/\//, name);
    assert.doesNotMatch(url, /\/(main|master|HEAD)\//, `${name} does not follow a moving branch`);
    assert.match(sha256, /^[0-9a-f]{64}$/, name);
  }
  const names = Object.entries(languages).flatMap(([filetype, { aliases = [] }]) => [filetype, ...aliases]);
  assert.equal(new Set(names).size, names.length);
});

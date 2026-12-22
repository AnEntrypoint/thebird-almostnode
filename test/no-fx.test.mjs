import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
const owned = tracked.filter((file) => !/^web\/vendor\/|package-lock\.json$|^docs\/|^test\/no-fx|^test\/fixtures\/shell-cases\.json$/.test(file));
const FORBIDDEN = /(?<![a-z])(lib|gm)?fx(?![a-z])|edge\.js|edgejs/i;

test('no repo-owned file mentions fx or edge.js', () => {
  const hits = owned.filter((file) => FORBIDDEN.test(readFileSync(root + file, 'utf8')));
  assert.deepEqual(hits, []);
});

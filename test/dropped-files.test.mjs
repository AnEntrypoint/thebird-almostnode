import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shellWords } from '../web/dropped-files.js';

test('paths of dropped files are typed as words that a shell reads back unchanged', () => {
  assert.equal(shellWords(['/workspace/Downloads/a-1.txt', "/workspace/Downloads/it's $HOME.txt"]), "/workspace/Downloads/a-1.txt '/workspace/Downloads/it'\\''s $HOME.txt'");
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consoleSink, plainValue, wrapBody } from '../web/fx-code-source.js';

test('a cjs body is wrapped in an async function that settles through the run module', () => {
  const source = wrapBody({ body: 'return 1', format: 'cjs', id: 7 });
  assert.match(source, /const __fxrun = require\("fxrun@7"\)/);
  assert.match(source, /\(\(fx, console, require\) => \(async \(\) => \{\nreturn 1\n\}\)\(\)\.then\(__fxrun\.done, __fxrun\.fail\)\)\(require\("fx@7"\)/);
});

test('an esm body keeps its leading imports at the top, pointed at this run\'s fx modules', () => {
  const source = wrapBody({ body: "import fx from 'fx';\nimport { fs_exists } from \"fx\";\nimport verb from 'fx/fs_exists';\nimport path from 'node:path';\nreturn await fs_exists({})", format: 'esm', id: 3 });
  const head = source.split('const __fxrun')[0];
  assert.equal(head, "import fx from 'fx@3';\nimport { fs_exists } from \"fx@3\";\nimport verb from 'fx@3/fs_exists';\nimport path from 'node:path';\n");
  assert.match(source, /\{\n\nreturn await fs_exists\(\{\}\)\n\}/);
});

test('console lines are bounded and objects print as JSON', () => {
  const sink = consoleSink();
  sink.api.log('a', { b: 1 });
  for (let index = 0; index < 300; index++) sink.api.log('x');
  assert.equal(sink.text().split('\n')[0], 'a {"b":1}');
  assert.equal(sink.dropped(), 101);
  assert.equal(plainValue(undefined), null);
  assert.deepEqual(plainValue({ a: [1, undefined] }), { a: [1, null] });
});

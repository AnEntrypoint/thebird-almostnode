import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extendUtil } from '../web/node-util.js';

const base = { inspect: () => '', format: (...args) => args.join(' ') };
const util = extendUtil(base, assert);

test('inspect carries the colour and style tables', () => {
  assert.deepEqual(util.inspect.colors.red, [31, 39]);
  assert.equal(util.inspect.styles.string, 'green');
});

test('styleText wraps text with the open and close codes', () => {
  assert.equal(util.styleText('red', 'x'), '\u001b[31mx\u001b[39m');
  assert.equal(util.styleText(['bold', 'green'], 'x'), '\u001b[1m\u001b[32mx\u001b[39m\u001b[22m');
  assert.throws(() => util.styleText('nope', 'x'), { code: 'ERR_INVALID_ARG_VALUE' });
});

test('parseArgs reads long, short, inline and positional arguments', () => {
  const result = util.parseArgs({ args: ['-v', '--name=a', '--out', 'b', 'file', '-n', '3'], options: { v: { type: 'boolean' }, name: { type: 'string' }, out: { type: 'string' }, n: { type: 'string', short: 'n' } }, allowPositionals: true });
  assert.deepEqual({ ...result.values }, { v: true, name: 'a', out: 'b', n: '3' });
  assert.deepEqual(result.positionals, ['file']);
  assert.throws(() => util.parseArgs({ args: ['--zip'], options: {} }), { code: 'ERR_PARSE_ARGS_UNKNOWN_OPTION' });
});

test('isDeepStrictEqual and getSystemErrorName answer as Node does', () => {
  assert.equal(util.isDeepStrictEqual({ a: [1] }, { a: [1] }), true);
  assert.equal(util.isDeepStrictEqual({ a: 1 }, { a: '1' }), false);
  assert.equal(util.getSystemErrorName(-2), 'ENOENT');
});

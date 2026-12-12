import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveExports, resolveImports } from '../web/engine/exports-map.js';

const pkg = {
  name: 'demo',
  exports: {
    '.': { import: './esm.js', require: './cjs.js', default: './fallback.js' },
    './feature': './feature.js',
    './utils/*': './lib/utils/*.js',
    './assets/': './static/',
    './nested': { node: { require: './nested-node.cjs' }, default: './nested.js' },
    './list': ['./a.js', './b.js'],
    './off': null,
  },
  imports: { '#internal': './internal.js', '#dep/*': './deps/*.js' },
};

test('exports resolve by condition, subpath, pattern and folder', () => {
  assert.deepEqual(resolveExports(pkg, 'demo', { require: true }), ['./cjs.js']);
  assert.deepEqual(resolveExports(pkg, 'demo'), ['./esm.js']);
  assert.deepEqual(resolveExports(pkg, 'demo/feature'), ['./feature.js']);
  assert.deepEqual(resolveExports(pkg, 'demo/utils/path'), ['./lib/utils/path.js']);
  assert.deepEqual(resolveExports(pkg, 'demo/assets/logo.png'), ['./static/logo.png']);
  assert.deepEqual(resolveExports(pkg, 'demo/nested', { require: true }), ['./nested-node.cjs']);
  assert.deepEqual(resolveExports(pkg, 'demo/list'), ['./a.js', './b.js']);
});

test('exports shorthand forms and missing entries', () => {
  assert.deepEqual(resolveExports({ name: 'a', exports: './x.js' }), ['./x.js']);
  assert.deepEqual(resolveExports({ name: 'a', exports: { import: './m.js', default: './d.js' } }, 'a', { require: true }), ['./d.js']);
  assert.equal(resolveExports({ name: 'a' }, 'a'), undefined);
  assert.throws(() => resolveExports(pkg, 'demo/missing'), /Missing "\.\/missing" specifier in "demo" package/);
  assert.throws(() => resolveExports(pkg, 'demo/off'), /Missing/);
  assert.throws(() => resolveExports({ name: 'a', exports: { './x': { worker: './w.js' } } }, 'a/x'), /No known conditions/);
});

test('imports resolve private specifiers', () => {
  assert.deepEqual(resolveImports(pkg, '#internal', { require: true }), ['./internal.js']);
  assert.deepEqual(resolveImports(pkg, '#dep/thing'), ['./deps/thing.js']);
  assert.equal(resolveImports({ name: 'a' }, '#x'), undefined);
});

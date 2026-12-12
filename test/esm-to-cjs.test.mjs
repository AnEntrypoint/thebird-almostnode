import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../web/vendor/acorn.mjs';
import { createEsmTransform } from '../scripts/engine-pin/esm-to-cjs.js';

const transform = createEsmTransform(parse);

const load = (files, entry) => {
  const cache = new Map();
  const run = (name) => {
    if (cache.has(name)) return cache.get(name).exports;
    if (!(name in files)) return { __native: name };
    const module = { exports: {} };
    cache.set(name, module);
    const code = transform(files[name]);
    new Function('require', 'exports', 'module', code)(run, module.exports, module);
    return module.exports;
  };
  return run(entry);
};

test('named exports keep local bindings visible to the module', () => {
  const ns = load({ a: 'export class A { who() { return "a"; } }\nexport class B extends A {}\nexport const make = () => new B().who();' }, 'a');
  assert.equal(ns.make(), 'a');
  assert.equal(new ns.B() instanceof ns.A, true);
});

test('default and named exports coexist, and default imports interop with CJS', () => {
  const ns = load({
    entry: 'import d, { x } from "esm"; import cjs from "cjs"; import * as all from "cjs"; export const out = [d(), x, cjs.v, all.default.v, all.v];',
    esm: 'export default function hello() { return "hi"; }\nexport const x = 2;',
    cjs: 'module.exports = { v: 7 };',
  }, 'entry');
  assert.deepEqual(ns.out, ['hi', 2, 7, 7, 7]);
});

test('a module that declares its own require does not break the imports', () => {
  const ns = load({
    entry: 'import { createRequire } from "mod"; const require = createRequire("x"); export const r = require("y");',
    mod: 'module.exports = { createRequire: () => (id) => "required:" + id };',
  }, 'entry');
  assert.equal(ns.r, 'required:y');
});

test('re-exports, export star and renamed exports', () => {
  const ns = load({
    entry: 'export * from "lib"; export { a as b, default as dd } from "lib"; export * as star from "lib"; import { a as local } from "lib"; export { local as renamed };',
    lib: 'export const a = 1; export const c = 3; export default "D";',
  }, 'entry');
  assert.equal(ns.a, 1);
  assert.equal(ns.c, 3);
  assert.equal(ns.b, 1);
  assert.equal(ns.dd, 'D');
  assert.equal(ns.star.c, 3);
  assert.equal(ns.renamed, 1);
});

test('destructured and let exports are live', () => {
  const ns = load({ a: 'export const { p, q: [r] } = { p: 1, q: [2] }; export let n = 0; export function bump() { n += 1; }' }, 'a');
  assert.equal(ns.p, 1);
  assert.equal(ns.r, 2);
  ns.bump();
  assert.equal(ns.n, 1);
});

test('anonymous default exports and CJS modules pass through', () => {
  const ns = load({ a: 'export default class {}' }, 'a');
  assert.equal(typeof ns.default, 'function');
  assert.equal(transform('module.exports = 1;'), 'module.exports = 1;');
});

test('a module that imports a namespace named Object still exports its bindings', () => {
  const ns = load({
    index: "import * as Object from './object'; export { Object }; export const kind = () => Object.kind;",
    './object': 'export const kind = "obj";',
  }, 'index');
  assert.equal(ns.kind(), 'obj');
  assert.equal(ns.Object.kind, 'obj');
});

test('an export can be reassigned by a CommonJS consumer', () => {
  const ns = load({ a: 'export const x = 1; export default function f() {}' }, 'a');
  ns.default = 5;
  ns.x = 2;
  assert.equal(ns.default, 5);
  assert.equal(ns.x, 2);
});

test('a namespace import of a CommonJS module that exports default keeps the module as default', () => {
  const ns = load({ a: "import * as ns from './b'; export const seen = () => ns.default;", './b': 'exports.default = 1; exports.other = 2;' }, 'a');
  assert.equal(typeof ns.seen(), 'object');
});

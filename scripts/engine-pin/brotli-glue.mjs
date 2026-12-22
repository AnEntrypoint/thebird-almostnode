import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PATCHES = [
  { what: 'start function', from: 'async function init(input) {', to: 'export function startSync(module) {' },
  { what: 'default address', from: "    if (typeof input === 'undefined') {\n        input = new URL('brotli_wasm_bg.wasm', import.meta.url);\n    }\n", to: '' },
  { what: 'fetch', from: "    if (typeof input === 'string' || (typeof Request === 'function' && input instanceof Request) || (typeof URL === 'function' && input instanceof URL)) {\n        input = fetch(input);\n    }\n", to: '' },
  { what: 'instantiation', from: '    const { instance, module } = await load(await input, imports);\n', to: '    const instance = new WebAssembly.Instance(module, imports);\n' },
  { what: 'module record', from: '    init.__wbindgen_wasm_module = module;\n', to: '' },
  { what: 'default export', from: 'export default init;', to: '' },
];

export const brotliGlue = (work) => ({
  name: 'brotli-glue',
  setup(build) {
    build.onResolve({ filter: /^brotli-glue$/ }, () => ({ path: 'brotli-glue', namespace: 'brotli-glue' }));
    build.onLoad({ filter: /.*/, namespace: 'brotli-glue' }, () => {
      let contents = readFileSync(join(work, 'node_modules', 'brotli-wasm', 'pkg.web', 'brotli_wasm.js'), 'utf8');
      for (const { what, from, to } of PATCHES) {
        const found = contents.split(from).length - 1;
        if (found !== 1) throw new Error(`brotli-wasm: expected 1 ${what}, found ${found}`);
        contents = contents.replace(from, () => to);
      }
      return { contents, loader: 'js' };
    });
  },
});

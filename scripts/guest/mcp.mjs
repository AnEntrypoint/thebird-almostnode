import { join } from 'node:path';
import { build } from 'esbuild';

const root = join(import.meta.dirname, '..', '..');
const banner = { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" };
await build({ entryPoints: [join(root, 'scripts', 'mcp', 'agents.js')], outdir: join(root, '.thebird', 'guest', 'mcp'), bundle: true, minify: true, format: 'esm', platform: 'node', mainFields: ['module', 'main'], banner, target: 'node24' });

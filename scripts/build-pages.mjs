import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { fetchReleased, IMAGE, imageDir, imageKey } from '../src/linux-image.js';
import { packSiteBrotli, verifySiteBrotli } from './pack-site-brotli.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = join(root, 'node_modules');
const MACHINE_ASSETS = ['unkernel.wasm', 'virgl.mjs', 'virgl.wasm', 'kwvk-naga.wasm'];
const NOTICES = { unkernel: ['LICENSE', 'LICENSE-MIT', 'THIRD-PARTY.md'], wland: ['LICENSE'], '@xterm/xterm': ['LICENSE'] };
const PAGE = { bundle: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'none', nodePaths: [modules], allowOverwrite: true };
const GUEST = ['agent.mjs', 'network.mjs'].map((name) => `web/linux/guest/${name}`);

const siteBuildId = (out) => {
  const hash = createHash('sha256');
  const walkInto = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const abs = join(dir, name);
      if (statSync(abs).isDirectory()) walkInto(abs);
      else hash.update(relative(out, abs) + '\0').update(readFileSync(abs));
    }
  };
  walkInto(join(out, 'web'));
  return hash.digest('hex').slice(0, 16);
};

const copyInto = (out, name, target = name) => {
  mkdirSync(dirname(join(out, target)), { recursive: true });
  copyFileSync(join(modules, name), join(out, target));
};

export async function buildPages(out = join(root, '_site')) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'web'), join(out, 'web'), { recursive: true });
  cpSync(join(root, 'sdk'), join(out, 'sdk'), { recursive: true });
  copyFileSync(join(root, 'web', 'terminal.html'), join(out, 'index.html'));
  for (const name of MACHINE_ASSETS) copyInto(out, `unkernel/dist/${name}`, `web/${name}`);
  for (const [name, files] of Object.entries(NOTICES)) for (const file of files) copyInto(out, `${name}/${file}`, `licenses/${name}/${file}`);
  copyInto(out, '@xterm/xterm/css/xterm.css');
  copyInto(out, 'wland/dist/wland.wasm', 'web/wland.wasm');
  writeFileSync(join(out, 'package.json'), '{"sideEffects": true}\n');
  await build({ ...PAGE, entryPoints: { 'terminal.bundle': join(root, 'web', 'terminal.js') }, outdir: join(out, 'web'), splitting: true, chunkNames: 'part-[hash]', keepNames: true });
  await build({ ...PAGE, entryPoints: GUEST.map((file) => join(root, file)), outdir: join(out, 'web/linux/guest'), outExtension: { '.js': '.mjs' }, platform: 'node', target: 'node24', plugins: [{ name: 'guest-packages', setup: ({ onResolve }) => onResolve({ filter: /^\/node_modules\// }, ({ path }) => ({ path: join(root, path) })) }] });
  const routesPath = join(out, 'web', 'thebird-sw-routes.js');
  await build({ ...PAGE, entryPoints: [routesPath], outfile: routesPath });
  if (/\b(?:from|import)\s*\(?\s*["'][^./"']/.test(readFileSync(routesPath, 'utf8'))) throw new Error('web/thebird-sw-routes.js still has a bare import: the service worker cannot resolve it');
  rmSync(join(out, 'package.json'));
  await build({ ...PAGE, entryPoints: [join(root, 'web', 'gm-sdk.js')], outfile: join(out, 'gm.min.js') });
  writeFileSync(join(out, 'index.html'), readFileSync(join(out, 'index.html'), 'utf8').replace('src="web/terminal.js"', 'src="web/terminal.bundle.js"').replace('</head>', '<meta name="thebird-static" content="pages"></head>'));
  writeFileSync(join(out, '.nojekyll'), '');
  writeFileSync(join(out, 'sw.js'), `export const BUILD = '${siteBuildId(out)}';\nimport './web/package-sw.js';\n`);
  await packSiteBrotli(out, join(out, 'thebird-package.tar.br'));
  verifySiteBrotli(out, join(out, 'thebird-package.json'));
  return out;
}

export async function addLinuxImage(out = join(root, '_site')) {
  if (!existsSync(join(imageDir(), IMAGE)) && !await fetchReleased()) throw new Error(`no Linux image ${imageKey()} is built or released: run node scripts/linux-image/build.mjs`);
  cpSync(imageDir(), join(out, 'linux'), { recursive: true });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = await buildPages();
  if (process.argv.includes('--linux')) await addLinuxImage(out);
  console.log(`site written to ${out}`);
}

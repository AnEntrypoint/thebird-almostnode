import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { vendorFloosie } from './vendor-floosie.mjs';
import { verifyBundle } from './engine-bundle.mjs';
import { packSiteBrotli, verifySiteBrotli } from './pack-site-brotli.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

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

export async function buildPages(out = join(root, '_site')) {
  if (!existsSync(join(root, 'web', 'vendor', 'floosie', 'browser.js'))) await vendorFloosie();
  for (const name of ['engine-deps', 'sqlite']) verifyBundle(name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'web'), join(out, 'web'), { recursive: true, filter: (source) => !source.startsWith(join(root, 'web', 'vendor', 'floosie')) });
  cpSync(join(root, 'sdk'), join(out, 'sdk'), { recursive: true });
  copyFileSync(join(root, 'web', 'terminal.html'), join(out, 'index.html'));
  writeFileSync(join(out, 'package.json'), '{"sideEffects": true}\n');
  await build({
    entryPoints: [join(out, 'web', 'terminal.js')],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    outfile: join(out, 'web', 'terminal.bundle.js'),
    minify: true,
    legalComments: 'none',
    nodePaths: [join(root, 'node_modules')],
  });
  const workerPath = join(out, 'web', 'shell-worker.js');
  const worker = await build({
    entryPoints: [workerPath],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    write: false,
    minify: true,
    legalComments: 'none',
    nodePaths: [join(root, 'node_modules')],
  });
  writeFileSync(workerPath, worker.outputFiles[0].contents);
  rmSync(join(out, 'package.json'));
  await build({
    entryPoints: [join(root, 'web', 'gm-sdk.js')],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    outfile: join(out, 'gm.min.js'),
    minify: true,
    legalComments: 'none',
    nodePaths: [join(root, 'node_modules')],
  });
  writeFileSync(join(out, 'index.html'), readFileSync(join(out, 'index.html'), 'utf8').replace('src="web/terminal.js"', 'src="web/terminal.bundle.js"').replace('</head>', '<meta name="thebird-static" content="pages"></head>'));
  writeFileSync(join(out, '.nojekyll'), '');
  writeFileSync(join(out, 'sw.js'), `export const BUILD = '${siteBuildId(out)}';\nimport './web/package-sw.js';\n`);
  writeFileSync(join(out, 'web', 'features.json'), readFileSync(join(root, 'web', 'features.json')));
  await packSiteBrotli(out, join(out, 'thebird-package.tar.br'));
  verifySiteBrotli(out, join(out, 'thebird-package.json'));
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`site written to ${await buildPages()}`);
}

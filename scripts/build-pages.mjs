import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { vendor, verify } from './vendor.mjs';
import { execFileSync } from 'node:child_process';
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

const writeDriveClient = (out, { THEBIRD_GOOGLE_CLIENT_ID: id, THEBIRD_GOOGLE_CLIENT_SECRET: secret, THEBIRD_GOOGLE_PICKER_CLIENT_ID: picker }) => {
  if (!id) return;
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) throw new Error('THEBIRD_GOOGLE_CLIENT_ID is not a client ID of Google: see docs/google-drive.md');
  if (!secret) throw new Error('THEBIRD_GOOGLE_CLIENT_SECRET is missing: see docs/google-drive.md');
  writeFileSync(join(out, 'web', 'drive', 'client.json'), `${JSON.stringify({ id, secret, picker: picker || undefined })}\n`);
};

export async function buildPages(out = join(root, '_site')) {
  if (!existsSync(join(root, 'web', 'vendor', 'floosie', 'browser.js'))) await vendor('floosie');
  for (const name of ['engine-deps', 'sqlite', 'file-tools', 'freefall-deps']) verify(name);
  execFileSync(process.execPath, [join(root, 'scripts', 'build-opencode.mjs')], { stdio: 'inherit' });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'web'), join(out, 'web'), { recursive: true, filter: (source) => !source.startsWith(join(root, 'web', 'vendor', 'floosie')) && !source.startsWith(join(root, 'web', 'opencode', 'worker')) });
  cpSync(join(root, 'sdk'), join(out, 'sdk'), { recursive: true });
  writeDriveClient(out, process.env);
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
  const routesPath = join(out, 'web', 'thebird-sw-routes.js');
  const routes = await build({
    entryPoints: [routesPath],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    write: false,
    minify: true,
    legalComments: 'none',
    nodePaths: [join(root, 'node_modules')],
  });
  const routesText = routes.outputFiles[0].text;
  if (/\b(?:from|import)\s*\(?\s*["'][^./"']/.test(routesText)) throw new Error('web/thebird-sw-routes.js still has a bare import: the service worker cannot resolve it');
  writeFileSync(routesPath, routesText);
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
  await packSiteBrotli(out, join(out, 'thebird-package.tar.br'));
  verifySiteBrotli(out, join(out, 'thebird-package.json'));
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`site written to ${await buildPages()}`);
}

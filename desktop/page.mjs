import { createReadStream, cpSync, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WISP_PATH, handleWispUpgrade } from '../src/wisp.js';

const desktop = import.meta.dirname;
const root = join(desktop, '..');
const GUEST = [join(root, 'guest'), join(root, '.thebird', 'guest')];
const DROPPED = /^(nitro|unkernel:distro-images)/;
const ABSOLUTE = /(["'`(])\/(vm\/|vm-sw\.js|vm-ws\.js|licenses\.md|distros\/|icon-|apple-touch-icon)/g;
const GROUPS = 'export const GROUPS: Group[] = [';
const TITLES = [[/<title>unkernel<\/title>/, '<title>thebird</title>'], [/(name="apple-mobile-web-app-title" content=)"unkernel"/, '$1"thebird"'], [/^<(meta property="og:|meta name="twitter:|link rel="alternate").*\n/gm, '']];

const replaced = (text, search, replacement) => {
  if (text.split(search).length === 1) throw new Error(`unkernel's page no longer has ${search}: update desktop/page.mjs`);
  return text.replace(search, replacement);
};

const guestFiles = () => GUEST.filter((folder) => existsSync(folder)).flatMap((folder) => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name))
  .map((file) => ({ file, path: relative(folder, file).split(sep).join('/') })));

const guestIndex = (files) => JSON.stringify(files.map(({ file, path }) => {
  const { mode, size } = statSync(file);
  return [path, mode & 0o777, size];
}));

const based = (base) => {
  const escaped = base.replaceAll('/', '\\/');
  return (text) => text.replace(ABSOLUTE, `$1${base}$2`).replaceAll('^\\/vm\\/', `^${escaped}vm\\/`);
};

const extend = ({ page, base }) => {
  const sdk = join(page, 'sdk.ts');
  const ours = join(desktop, 'sdk.js');
  const rebase = based(base);
  const apps = readdirSync(join(desktop, 'apps')).filter((name) => /\.js$/.test(name)).sort();

  return {
    name: 'thebird',
    enforce: 'pre',
    async resolveId(id, importer) {
      if (id.startsWith('unkernel-page/')) return join(page, id.slice('unkernel-page/'.length));
      if (importer === undefined || id.startsWith('\0')) return null;
      if (importer.startsWith(desktop + sep) && /^[@a-z]/.test(id)) return this.resolve(id, join(page, 'main.tsx'), { skipSelf: true });
      if (importer !== ours && basename(id) === 'sdk.ts' && resolve(dirname(importer), id) === sdk) return ours;
      return null;
    },
    transform(code, id) {
      const [file] = id.split('?');
      if (file === join(page, 'apps', 'index.ts')) {
        const names = apps.map((_, at) => `thebird${at}`);
        const imports = apps.map((name, at) => `import ${names[at]} from ${JSON.stringify(join(desktop, 'apps', name))};\n`);
        return `${imports.join('')}${replaced(code, GROUPS, `${GROUPS}${names.map((name) => `${name}, `).join('')}`)}`;
      }
      if (file === join(page, 'style.css')) return `${code}\n@source ${JSON.stringify(desktop)};\n`;
      return file.startsWith(page + sep) || file.startsWith('\0virtual:unkernel-kernel') ? rebase(code) : null;
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => replaced(TITLES.reduce((text, [search, replacement]) => replaced(text, search, replacement), html), 'src="/src/main.tsx"', `src="/@fs${join(desktop, 'main.js')}"`),
    },
    configureServer(server) {
      const files = () => new Map(guestFiles().map(({ file, path }) => [`/opt/${path}`, file]));
      server.httpServer?.on('upgrade', (request, socket, head) => new URL(request.url, 'http://localhost').pathname === WISP_PATH && handleWispUpgrade(request, socket, head));
      server.middlewares.use((request, response, next) => {
        const { pathname } = new URL(request.url, 'http://localhost');
        if (pathname === '/opt/index.json') return response.end(guestIndex(guestFiles()));
        const file = files().get(decodeURIComponent(pathname));
        if (file === undefined) return next();
        const [, first, last] = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? '') ?? [];
        const { size } = statSync(file);
        if (first !== undefined) response.writeHead(206, { 'content-range': `bytes ${first}-${Math.min(last, size - 1)}/${size}` });
        return createReadStream(file, first === undefined ? {} : { start: Number(first), end: Number(last) }).pipe(response);
      });
    },
  };
};

const load = async (source, image) => {
  const web = join(source, 'web');
  const kernel = join(root, 'node_modules', 'unkernel', 'dist');
  Object.assign(process.env, { KW_KERNEL: join(kernel, 'unkernel.wasm'), KW_GL: kernel, KW_VK: kernel, KW_DISTROS: image, KW_WISP: WISP_PATH });
  return { web, vite: await import(pathToFileURL(createRequire(join(web, 'package.json')).resolve('vite'))) };
};

const configOf = async ({ web, vite, command, base }) => {
  const { config } = await vite.loadConfigFromFile({ command, mode: command === 'build' ? 'production' : 'development' }, join(web, 'vite.config.ts'), web, undefined, undefined, 'native');
  const plugins = (await Promise.all(config.plugins.flat(Infinity))).flat(Infinity).filter((plugin) => plugin && !DROPPED.test(plugin.name));
  const { pages, ...environments } = config.environments;
  return { ...config, environments, configFile: false, root: web, base, plugins: [extend({ page: join(web, 'src'), base }), ...plugins] };
};

export const servePage = async ({ source, image, port, host = '127.0.0.1' }) => {
  const { web, vite } = await load(source, image);
  const config = await configOf({ web, vite, command: 'serve', base: '/' });
  const server = await vite.createServer({ ...config, server: { ...config.server, host, port, strictPort: true, fs: { allow: [source, root] } } });
  await server.listen();
  return server;
};

export const buildPage = async ({ source, image, base, out }) => {
  const { web, vite } = await load(source, image);
  const config = await configOf({ web, vite, command: 'build', base });
  await vite.build({ ...config, build: { ...config.build, outDir: out, emptyOutDir: true } });

  const rebase = based(base);
  for (const name of ['vm-sw.js', 'vm-ws.js', 'manifest.webmanifest']) await writeFile(join(out, name), rebase(await readFile(join(out, name), 'utf8')));
  await copyFile(join(desktop, 'isolation-worker.js'), join(out, 'sw.js'));

  const { pageSource, servedName } = await import(pathToFileURL(join(web, 'scripts', 'kernel.ts')));
  await mkdir(join(out, 'distros'));
  for (const distro of (await pageSource(false)).distros) await copyFile(distro.file, join(out, 'distros', servedName(distro)));

  const files = guestFiles();
  for (const { file, path } of files) cpSync(file, join(out, 'opt', path));
  writeFileSync(join(out, 'opt', 'index.json'), guestIndex(files));
};

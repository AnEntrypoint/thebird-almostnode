import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { constants, zstdCompress } from 'node:zlib';
import sirv from 'sirv';
import { unkernelDir } from '../src/unkernel.js';
import { serveWisp, WISP_PATH } from '../src/wisp.js';
import { appletEdits } from './applets.js';
import { GUEST_CHUNK, piecesOf } from './image-pieces.js';

const desktop = import.meta.dirname;
const root = join(desktop, '..');
const SERVED = { opt: [join(root, 'guest'), join(root, '.thebird', 'guest')], craft: [join(root, '.thebird', 'craft-web')] };
const PAGES = { 'sw.js': 'isolation-worker.js', 'terminal.html': 'terminal.html' };
const IMAGE_NOTES = ['image.json', 'packages.list'];
const DROPPED = /^(nitro|unkernel:distro-images)/;
const DROPPED_PAGES = ['llms.txt', 'og.png', 'reset.html'];
const AS_IS = /^(opencode|craft\/parts)\/|\.(zst|gz|gzip|png|webp|woff2)$/;
const PACKED_FROM = 64 * 1024;
const PACKED_AT_MOST = 0.9;
const ABSOLUTE = /(["'`(])\/(vm\/|vm-sw\.js|vm-ws\.js|licenses\.md|distros\/|icon-|apple-touch-icon)/g;
const TITLES = [[/<title>unkernel<\/title>/, '<title>thebird</title>'], [/(name="apple-mobile-web-app-title" content=)"unkernel"/, '$1"thebird"'], [/^<(meta property="og:|meta name="twitter:|link rel="alternate").*\n/gm, '']];
const TIME_LIMIT = [/\tsetTimeout\(\(\) => \{\s*if \(!KW\.ui\) KW\.report\("watchdog"[\s\S]*?\}, 8000\);\n/, ''];
const apps = ['thebird.js', 'craft.js'];
const nestedWorker = JSON.stringify(join(desktop, 'nested-worker.js'));
const nested = [[/^/, `import { Worker } from ${nestedWorker};\n`]];
const EDITS = {
  ...appletEdits,
  'web/src/apps/index.ts': [
    [/^/, apps.map((name, at) => `import thebird${at} from ${JSON.stringify(join(desktop, 'apps', name))};\n`).join('')],
    ['export const GROUPS: Group[] = [', `export const GROUPS: Group[] = [${apps.map((_, at) => `thebird${at}, `).join('')}`],
  ],
  'web/src/apps/media/index.ts': [['camera, filmcraft, radio', 'camera, radio'], ['mpv, FilmCraft, internet radio and speech', 'mpv, internet radio and speech']],
  'web/src/apps/agents/opencode.ts': [
    ['The opencode coding agent, installed into ~/.opencode/bin on first use', 'The opencode coding agent, its server on the engine of the browser'],
    [/commands: \[\n[\s\S]*?\n\t\],/, 'commands: ["cd /workspace && opencode"],'],
  ],
  'web/src/autosuspend.ts': [['mobile ? AUTO_SUSPEND_NOW : AUTO_SUSPEND_OFF', 'mobile ? AUTO_SUSPEND_NOW : "30"']],
  'web/src/boot.ts': [
    [/^/, `import { atRest } from ${JSON.stringify(join(desktop, 'rest.js'))};\nimport { dropSeed, seeded } from ${JSON.stringify(join(desktop, 'seed.js'))};\n`],
    ['async suspend() {\n\t\t\t// What', 'async suspend() {\n\t\t\tif (cfg.autosuspend) await atRest(vm!);\n\t\t\t// What'],
    ['async function boot() {\n\t\tawait claimDisk();', `let seed: Awaited<ReturnType<typeof seeded>> = null;
	async function boot() {
		await claimDisk();
		if (cfg.data && !otherTab) seed = await seeded({ config: cfg, kernelUrl, distro: distroRef, devices: sessionDevices(), progress: ui.download }).catch((e: Error) => (ui.hostLog(\`[thebird] no started machine: \${e.message}\`), null));
		else dropSeed();`],
    ['\t\tdropLegacyScope();', '\t\t'],
    ['const session = sessionInfo();', 'const session = seed ? Promise.resolve(seed.meta) : sessionInfo();'],
    ['const snap = await loadSession();', 'const snap = seed?.snapshot ?? await loadSession();'],
    ['sayResumed(resumed.saved);\n\t\t}\n\t\tconst res', 'if (!seed) sayResumed(resumed.saved);\n\t\t}\n\t\tconst res'],
  ],
  'web/src/main.tsx': [['"No JSPI (WebAssembly stack switching)"', '"This browser cannot run thebird"'], [/const timer = setTimeout\([\s\S]*?\}, 20000\);/, 'const timer = 0;']],
  'web/src/ui.ts': [
    ['It is on by default in Chrome and Edge 137+ (desktop and Android) and in Safari 27+ (macOS, iOS and iPadOS 27).', 'Chrome and Edge have it from version 137, Firefox from 153, Safari from 27 (macOS, iOS and iPadOS 27).'],
    ['" Firefox only has it behind about:config javascript.options.wasm_js_promise_integration (Nightly)."', '` This is Firefox ${B.v}: update it.`'],
  ],
  'web/src/config.ts': [['Math.floor(hc / 2)', '2 * Math.floor(hc / 4)']],
  'web/src/wayland.ts': [
    [/^/, 'export const texts = new Set<number>();\n'],
    ['copyOut(ev);\n', 'copyOut(ev);\n\t\t\t\t\tif (ev.type === "text-input" || ev.type === "disconnect") texts[ev.active ? "add" : "delete"](ev.conn);\n'],
  ],
  'web/src/style.css': [[/$/, `\n@source ${JSON.stringify(desktop)};\n`]],
  'js/core/block.ts': [
    [/^/, `import { fetchPieces } from ${JSON.stringify(join(desktop, 'image-pieces.js'))};\nimport { missing } from ${JSON.stringify(join(desktop, 'newer-site.js'))};\n`],
    [/\bfetch\(url, /g, 'fetchPieces(url, '],
    ['else s.fail(err);', 'else {\n\t\t\t\tif (/HTTP 4(?!08|29)|image changed/.test(String(err))) missing();\n\t\t\t\tsetTimeout(s.ok, 1000);\n\t\t\t}'],
  ],
  'js/core/opfs-disk.ts': [
    [/^/, `import { held, watchRoom } from ${JSON.stringify(join(desktop, 'disk-room.js'))};\n`],
    ['this.onError = onError ?? null;', 'this.onError = onError ?? null;\n\t\tthis.grew = watchRoom(this);'],
    ['if (!had) this.stats.creates++;', 'if (!had) {\n\t\t\tthis.stats.creates++;\n\t\t\tthis.grew();\n\t\t}'],
    ['const saved = write && !this.#ready(x, true)', 'const saved = write && !(this.#ready(x, true) && at + len <= (this.#sizes.get(x) ?? 0))'],
    ['return this.#serial(x, () => {\n\t\t\tconst f = this.#file(x, write);\n\t\t\treturn f instanceof Promise ? f.then(run) : run(f);\n\t\t});', 'return this.#serial(x, () => held(() => {\n\t\t\tconst f = this.#file(x, write);\n\t\t\treturn f instanceof Promise ? f.then(run) : run(f);\n\t\t}));'],
    ['if (!this.#tails.has(x)) {', 'if (!this.#tails.has(x) && (!write || at + single.length <= (this.#sizes.get(x) ?? 0))) {'],
  ],
  'js/core/http.ts': [['if (req.body) {', 'if (req.body ?? init?.body) {']],
  'js/web/disk.ts': [['DATA_DISK_NAME = "kwdata"', 'DATA_DISK_NAME = `thebird-${globalThis.THEBIRD_SANDBOX ?? self.name}`']],
  'js/web/worker.ts': [['name: "unkernel"', 'name: globalThis.THEBIRD_SANDBOX'], [/^/, `import { hostNested } from ${nestedWorker};\n`], ['w.addEventListener("message", revoke, { once: true });', 'hostNested(w);\n\tw.addEventListener("message", revoke, { once: true });']],
  'js/web/cpu.ts': nested,
  'js/web/wasi.ts': nested,
  'web/src/data.ts': [['name: "unkernel-data"', 'name: globalThis.THEBIRD_SANDBOX']],
  'web/src/session.ts': [['const DB = `${DB_PREFIX}${DB_VERSION}`;', 'export const sessionOf = (sandbox: string) => `${DB_PREFIX}${DB_VERSION}-${sandbox}`;\nconst DB = sessionOf(globalThis.THEBIRD_SANDBOX);']],
  'web/src/tailscale.ts': [['export const TAILSCALE_KEY = "kw.tailscale";', 'export const tailscaleOf = (sandbox: string) => `kw.tailscale.${sandbox}`;\nexport const TAILSCALE_KEY = tailscaleOf(globalThis.THEBIRD_SANDBOX);']],
};

const replaced = (text, edits) => edits.reduce((whole, [search, replacement]) => {
  if (!(typeof search === 'string' ? whole.includes(search) : search.test(whole))) throw new Error(`unkernel's page no longer has ${search}: update desktop/page.mjs`);
  return whole.replace(search, typeof search === 'string' ? () => replacement : replacement);
}, text);

const filesOf = (name) => SERVED[name].filter((folder) => existsSync(folder)).flatMap((folder) => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name))
  .map((file) => ({ file, path: relative(folder, file).split(sep).join('/') }))
  .filter(({ path }) => !/(^|\/)\./.test(path)));

const guestIndex = (nameOf) => JSON.stringify(filesOf('opt').map(({ file, path }) => {
  const { mode, size } = statSync(file);
  return [path, mode & 0o777, size, ...nameOf(file, path)];
}));

const hashed = (bytes, extension) => `${createHash('sha256').update(bytes).digest('hex').slice(0, 20)}${extension}`;

const framesOf = (bytes) => Promise.all(Array.from({ length: Math.ceil(bytes.length / GUEST_CHUNK) }, (_, at) => promisify(zstdCompress)(bytes.subarray(at * GUEST_CHUNK, (at + 1) * GUEST_CHUNK), { params: { [constants.ZSTD_c_compressionLevel]: 19 } })));

const storeGuest = async (out) => {
  const stored = new Map();
  for (const { file, path } of filesOf('opt')) {
    const bytes = readFileSync(file);
    const twin = join(out, 'craft', 'store', basename(path));
    if (path.startsWith('craft/parts/') && existsSync(twin) && readFileSync(twin).equals(bytes)) {
      stored.set(path, [`../craft/store/${basename(path)}`]);
      continue;
    }
    const frames = bytes.length >= PACKED_FROM && !AS_IS.test(path) ? await framesOf(bytes) : [];
    const packed = Buffer.concat(frames);
    const small = frames.length > 0 && packed.length <= bytes.length * PACKED_AT_MOST;
    const name = small ? hashed(packed, '.zst') : hashed(bytes, extname(file));
    writeFileSync(join(out, 'opt', name), small ? packed : bytes);
    stored.set(path, small ? [name, frames.map((frame) => frame.length)] : [name]);
  }
  return stored;
};

const based = (base) => {
  const escaped = base.replaceAll('/', '\\/');
  return (text) => text.replace(ABSOLUTE, `$1${base}$2`).replaceAll('^\\/vm\\/', `^${escaped}vm\\/`);
};

const real = (file) => (existsSync(file) ? realpathSync(file) : file);

const edited = ({ source, base, applied }) => {
  const rebase = based(base);
  const targets = new Map(Object.keys(EDITS).map((path) => [real(join(source, path)), path]));
  return {
    name: 'thebird:edits',
    enforce: 'pre',
    transform(code, id) {
      const file = real(id.split('?')[0]);
      const target = targets.get(file);
      if (!target && !relative(source, file).split(sep).join('/').startsWith('web/src/') && !id.startsWith('\0virtual:unkernel-kernel')) return null;
      if (target) applied.add(target);
      return rebase(target ? replaced(code, EDITS[target]) : code);
    },
  };
};

const extended = ({ page }) => {
  const sdk = join(page, 'sdk.ts');
  const ours = join(desktop, 'sdk.js');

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
    transformIndexHtml: { order: 'pre', handler: (html) => replaced(html, [...TITLES, TIME_LIMIT, ['src="/src/main.tsx"', `src="/@fs${join(desktop, 'main.js')}"`]]) },
    configureServer(server) {
      serveWisp(server.httpServer);
      server.middlewares.use('/opt/index.json', (request, response) => response.end(guestIndex((file, path) => [path])));
      for (const [name, folders] of Object.entries(SERVED)) for (const folder of folders) server.middlewares.use(`/${name}`, sirv(folder, { dev: true, setHeaders: (response) => response.setHeader('cross-origin-embedder-policy', 'require-corp') }));
      const pages = sirv(desktop, { dev: true });
      for (const [name, file] of Object.entries(PAGES)) server.middlewares.use(`/${name}`, (request, ...rest) => pages(Object.assign(request, { url: `/${file}` }), ...rest));
    },
  };
};

const load = async ({ source: folder, image, command, base }) => {
  const source = realpathSync(folder);
  const web = join(source, 'web');
  const kernel = join(unkernelDir(), 'dist');
  Object.assign(process.env, { KW_KERNEL: join(kernel, 'unkernel.wasm'), KW_GL: kernel, KW_VK: kernel, KW_DISTROS: image, KW_WISP: WISP_PATH });
  const { pageSource, servedName } = await import(pathToFileURL(join(web, 'scripts', 'kernel.ts')));
  const { distros: [distro] } = await pageSource(command === 'serve');
  return { source, web, command, base, applied: new Set(), distro, served: servedName(distro), vite: await import(pathToFileURL(createRequire(join(web, 'package.json')).resolve('vite'))) };
};

const configOf = async ({ source, web, vite, command, base, applied, distro }) => {
  const { config } = await vite.loadConfigFromFile({ command, mode: command === 'build' ? 'production' : 'development' }, join(web, 'vite.config.ts'), web, undefined, undefined, 'native');
  const plugins = (await Promise.all(config.plugins.flat(Infinity))).flat(Infinity).filter((plugin) => plugin && !DROPPED.test(plugin.name));
  const { pages, ...environments } = config.environments;
  const own = () => edited({ source, base, applied });
  const define = { ...config.define, 'import.meta.env.THEBIRD_IMAGE': JSON.stringify(distro.sha256), 'import.meta.env.THEBIRD_IMAGE_SIZE': command === 'build' ? statSync(distro.file).size : 'undefined' };
  return { ...config, define, environments, configFile: false, root: web, base, worker: { ...config.worker, plugins: () => [own()] }, plugins: [extended({ page: join(web, 'src') }), own(), ...plugins] };
};

export const servePage = async ({ source, image, port, host = '127.0.0.1' }) => {
  const loaded = await load({ source, image, command: 'serve', base: '/' });
  const config = await configOf(loaded);
  const server = await loaded.vite.createServer({ ...config, server: { ...config.server, host, port, strictPort: true, fs: { allow: [loaded.source, root] } } });
  await server.listen();
  return server;
};

export const buildPage = async ({ source, image, base, out }) => {
  const loaded = await load({ source, image, command: 'build', base });
  const config = await configOf(loaded);
  await loaded.vite.build({ ...config, build: { ...config.build, outDir: out, emptyOutDir: true } });
  const unapplied = Object.keys(EDITS).filter((path) => !loaded.applied.has(path));
  if (unapplied.length > 0) throw new Error(`desktop/page.mjs did not edit ${unapplied.join(', ')}: the build of ${loaded.source} never read ${unapplied.length > 1 ? 'these files' : 'this file'}`);

  const rebase = based(base);
  const change = (name, edit) => writeFileSync(join(out, name), edit(rebase(readFileSync(join(out, name), 'utf8'))));
  for (const name of ['vm-sw.js', 'vm-ws.js']) change(name, (text) => text);
  change('manifest.webmanifest', (text) => JSON.stringify({ ...JSON.parse(text), id: base, name: 'thebird', short_name: 'thebird', description: 'A Linux machine in the browser', start_url: base, scope: base }));
  for (const name of DROPPED_PAGES) rmSync(join(out, name));
  for (const [name, file] of Object.entries(PAGES)) copyFileSync(join(desktop, file), join(out, name));

  const whole = readFileSync(loaded.distro.file);
  mkdirSync(join(out, 'distros', loaded.served), { recursive: true });
  for (const [number, [from, to]] of piecesOf(whole.length).entries()) writeFileSync(join(out, 'distros', loaded.served, String(number)), whole.subarray(from, to));
  for (const name of IMAGE_NOTES) cpSync(join(image, name), join(out, 'distros', name));

  for (const { file, path } of filesOf('craft')) cpSync(file, join(out, 'craft', path));
  mkdirSync(join(out, 'opt'), { recursive: true });
  const stored = await storeGuest(out);
  writeFileSync(join(out, 'opt', 'index.json'), guestIndex((file, path) => stored.get(path)));
};

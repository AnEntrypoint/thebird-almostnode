import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createKernel, fetchDistro, fetchRoutes, NetStack, nodeFs } from 'unkernel/node';
import { fetchReleased, IMAGE, imageDir, imageKey, sdkVersion } from '../../src/linux-image.js';
import { npmInOneFile } from './npm-in-one-file.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const REPOSITORY = 'https://github.com/pithings/unkernel';
const NODE = { version: '24.24.0', sha256: '1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31' };
const UV = {
  url: 'http://files.pythonhosted.org/packages/c0/6d/7b67b9def9b7f3fa40141c2fba461f33e88d3c55f0be90e55c77386b201d/uv-0.14.0-py3-none-manylinux_2_28_aarch64.whl',
  sha256: '48006965143d897c13ea391911db5611305bddbfb87cd3703ee5ffe72515a471',
};
const EPOCH = 1797897600;
const MEMORY_MIB = 4000;
const packages = readFileSync(join(here, 'packages.txt'), 'utf8').split(/\s+/).filter(Boolean);

const run = (command, args, options) => execFileSync(command, args, { stdio: 'inherit', ...options });

const checkout = (source) => {
  if (!existsSync(join(source, '.git'))) run('git', ['clone', '--quiet', '--depth', '1', '--branch', `v${sdkVersion}`, REPOSITORY, source]);
};

const listsOf = (source) => {
  const snapshot = execFileSync('bash', ['-c', '. guest/distro/debian/pins.sh && printf %s "$DEBIAN_LISTS_SNAPSHOT"'], { cwd: source, encoding: 'utf8' });
  if (!snapshot) throw new Error('unkernel no longer pins DEBIAN_LISTS_SNAPSHOT in guest/distro/debian/pins.sh');
  return snapshot;
};

const snapshotRoute = (snapshot, pool) => async ({ url }) => {
  const [, archive, ...rest] = decodeURIComponent(new URL(url).pathname).split('/');
  const held = join(pool, archive, ...rest);
  if (!existsSync(held)) {
    const response = await fetch(`https://snapshot.debian.org/archive/${archive}/${snapshot}/${rest.map(encodeURIComponent).join('/')}`);
    if (!response.ok) return response;
    mkdirSync(dirname(held), { recursive: true });
    writeFileSync(held, new Uint8Array(await response.arrayBuffer()));
  }
  const bytes = readFileSync(held);
  return new Response(bytes, { headers: { 'content-length': String(bytes.length) } });
};

const installPackages = async ({ source, share, pool, id }) => {
  rmSync(share, { recursive: true, force: true });
  cpSync(here, share, { recursive: true });
  writeFileSync(join(share, 'settings'), `PACKAGES='${packages.join(' ')}'\nNODE_VERSION=${NODE.version}\nNODE_SHA256=${NODE.sha256}\nUV_URL=${UV.url}\nUV_SHA256=${UV.sha256}\nIMAGE_ID=${id}\nEPOCH=${EPOCH}\n`);
  const routes = { 'deb.debian.org': snapshotRoute(listsOf(source), pool), 'nodejs.org': 'https://nodejs.org', 'files.pythonhosted.org': 'https://files.pythonhosted.org', 'registry.npmjs.org': 'https://registry.npmjs.org' };
  const machine = await createKernel({
    distro: await fetchDistro('debian'),
    memoryMiB: MEMORY_MIB,
    net: new NetStack({ backend: fetchRoutes(undefined, routes) }),
    mounts: { '/run/thebird-build': nodeFs(share) },
    commands: { 'npm-in-one-file': () => npmInOneFile(join(share, 'npm')) },
  });
  const installing = await machine.spawn('bash', ['/run/thebird-build/layer.sh'], { user: 'root', pty: false });
  await Promise.all([installing.stdout, installing.stderr].map(async (stream) => {
    for await (const bytes of stream) process.stderr.write(bytes);
  }));
  const ended = await installing.ended;
  machine.stop();
  if (ended.type !== 'exit' || ended.code !== 0) throw new Error(`installing the packages failed: ${JSON.stringify(ended)}`);
};

export const buildImage = async ({ work, out }) => {
  const source = join(work, 'unkernel');
  const share = join(work, 'share');
  const build = join(work, 'build');
  const id = `thebird-${imageKey()}`;
  checkout(source);
  await installPackages({ source, share, pool: join(work, 'pool'), id });
  run('bash', [join(here, 'pack.sh'), join(share, 'root.tar'), id, String(EPOCH)], { cwd: source, env: { ...process.env, KW_BUILD: build, KW_DISTRO_DIR: share } });
  const image = join(build, 'distro', 'debian.erofs');
  mkdirSync(out, { recursive: true });
  copyFileSync(image, join(out, IMAGE));
  copyFileSync(join(share, 'packages.list'), join(out, 'packages.list'));
  const about = { id, size: statSync(image).size, unkernel: sdkVersion, node: NODE.version, source: `${REPOSITORY}/tree/v${sdkVersion}` };
  writeFileSync(join(out, 'image.json'), `${JSON.stringify(about, null, 2)}\n`);
  return about;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { work: { type: 'string', default: join(root, '.thebird', 'linux-image') }, out: { type: 'string', default: imageDir() }, key: { type: 'boolean', default: false }, fetch: { type: 'boolean', default: false } } });
  if (values.key) console.log(imageKey());
  else if (values.fetch) console.log(`Linux image ${imageKey()}: ${await fetchReleased() ? 'fetched' : 'not released'}`);
  else {
    console.log(JSON.stringify(await buildImage({ work: resolve(values.work), out: resolve(values.out) }), null, 2));
    process.exit(0);
  }
}

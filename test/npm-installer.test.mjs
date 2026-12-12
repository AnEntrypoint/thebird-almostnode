import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { buildIdealTree, createNode, lookup, walkNodes, pickManifest, PLATFORM, platformSupported } from '../web/npm-tree.js';
import { classifySpec, parseRequest, splitSpec, tarballUrlFor } from '../web/npm-spec.js';
import { readTarEntries, verifyIntegrity } from '../web/npm-tar.js';
import { parseNpmrc, registryConfig } from '../web/npm-registry.js';

const version = (name, ver, extra = {}) => ({ name, version: ver, dist: { tarball: `https://r/${name}/-/${name}-${ver}.tgz` }, ...extra });

const fakeRegistry = (packages) => ({
  packument: async (name) => {
    const versions = packages[name];
    if (!versions) throw Object.assign(new Error(`${name} not found`), { code: 'E404' });
    const map = Object.fromEntries(versions.map((entry) => [entry.version, entry]));
    return { name, 'dist-tags': { latest: versions[versions.length - 1].version }, versions: map };
  },
});

const rootOf = (manifest) => createNode({ name: manifest.name, manifest, parent: null, source: { kind: 'root', dir: '/p' } });

const placed = (root) => Object.fromEntries(walkNodes(root).filter((node) => node.parent).map((node) => [node.location, node.version]));

test('a shared dependency is hoisted and a conflicting one is nested', async () => {
  const registry = fakeRegistry({
    app: [version('app', '1.0.0')],
    a: [version('a', '1.0.0', { dependencies: { shared: '^1.0.0' } })],
    b: [version('b', '1.0.0', { dependencies: { shared: '^2.0.0' } })],
    shared: [version('shared', '1.5.0'), version('shared', '2.1.0')],
  });
  const root = rootOf({ name: 'app', version: '1.0.0', dependencies: { a: '^1', b: '^1' } });
  await buildIdealTree({ root, registry });
  const found = placed(root);
  assert.equal(found['node_modules/a'], '1.0.0');
  assert.equal(found['node_modules/b'], '1.0.0');
  const sharedVersions = Object.entries(found).filter(([location]) => location.endsWith('/shared')).map(([, ver]) => ver).sort();
  assert.deepEqual(sharedVersions, ['1.5.0', '2.1.0']);
  assert.ok(found['node_modules/shared']);
});

test('a nested placement never shadows a hoisted version its own parent needs', async () => {
  const registry = fakeRegistry({
    top: [version('top', '1.0.0', { dependencies: { parser: '^10', serial: '^2' } })],
    parser: [version('parser', '10.0.0', { dependencies: { ents: '^7', serial: '^2' } })],
    serial: [version('serial', '2.0.0', { dependencies: { ents: '^4' } })],
    ents: [version('ents', '4.5.0'), version('ents', '7.0.1')],
  });
  const root = rootOf({ name: 'app', version: '1.0.0', dependencies: { top: '^1' } });
  await buildIdealTree({ root, registry });
  const nodes = Object.fromEntries(walkNodes(root).map((node) => [node.location, node]));
  assert.equal(lookup(nodes['node_modules/parser'], 'ents').version, '7.0.1');
  assert.equal(lookup(nodes['node_modules/serial'], 'ents').version, '4.5.0');
});

test('bare-major ranges and the latest tag resolve', async () => {
  const registry = fakeRegistry({ dep: [version('dep', '3.9.0'), version('dep', '4.1.2'), version('dep', '4.9.9'), version('dep', '5.0.0')] });
  const root = rootOf({ name: 'app', version: '1.0.0', dependencies: { dep: '^4' } });
  await buildIdealTree({ root, registry });
  assert.equal(placed(root)['node_modules/dep'], '4.9.9');
});

test('optional dependencies for another platform are skipped, required ones are not', async () => {
  const registry = fakeRegistry({
    native: [version('native', '1.0.0', { os: ['darwin'] })],
    host: [version('host', '1.0.0', { optionalDependencies: { native: '^1' } })],
  });
  const root = rootOf({ name: 'app', version: '1.0.0', dependencies: { host: '^1' } });
  await buildIdealTree({ root, registry });
  const found = placed(root);
  assert.equal(found['node_modules/host'], '1.0.0');
  assert.equal(found['node_modules/native'], undefined);
  assert.equal(platformSupported({ os: ['linux'], cpu: ['wasm32'] }, PLATFORM), true);
  assert.equal(platformSupported({ cpu: ['x64'] }, PLATFORM), false);
});

test('optional peers are not installed unless something else brought them', async () => {
  const registry = fakeRegistry({
    lib: [version('lib', '1.0.0', { peerDependencies: { heavy: '^1' }, peerDependenciesMeta: { heavy: { optional: true } } })],
    heavy: [version('heavy', '1.0.0')],
  });
  const root = rootOf({ name: 'app', version: '1.0.0', dependencies: { lib: '^1' } });
  await buildIdealTree({ root, registry });
  assert.equal(placed(root)['node_modules/heavy'], undefined);
});

test('overrides replace a transitive version', async () => {
  const registry = fakeRegistry({
    a: [version('a', '1.0.0', { dependencies: { leaf: '^1.0.0' } })],
    leaf: [version('leaf', '1.0.0'), version('leaf', '1.4.0'), version('leaf', '2.0.0')],
  });
  const root = rootOf({ name: 'app', version: '1.0.0', dependencies: { a: '^1' }, overrides: { leaf: '1.0.0' } });
  await buildIdealTree({ root, registry, overrides: new Map([['leaf', '1.0.0']]) });
  assert.equal(placed(root)['node_modules/leaf'], '1.0.0');
});

test('pickManifest prefers the latest tag when it satisfies and rejects an empty match', () => {
  const packument = { 'dist-tags': { latest: '1.2.0' }, versions: { '1.0.0': version('p', '1.0.0'), '1.2.0': version('p', '1.2.0'), '1.3.0-beta.1': version('p', '1.3.0-beta.1') } };
  assert.equal(pickManifest(packument, '^1.0.0', 'p').version, '1.2.0');
  assert.equal(pickManifest(packument, 'latest', 'p').version, '1.2.0');
  assert.throws(() => pickManifest(packument, '^9', 'p'));
});

test('specs are classified and split', () => {
  assert.deepEqual(splitSpec('@scope/pkg@^1.2.3'), { name: '@scope/pkg', spec: '^1.2.3' });
  assert.deepEqual(splitSpec('pkg'), { name: 'pkg', spec: '' });
  assert.equal(classifySpec('npm:real@^2').type, 'alias');
  assert.equal(classifySpec('file:../x').type, 'file');
  assert.equal(classifySpec('link:../x').type, 'link');
  assert.equal(classifySpec('https://example.com/p.tgz').type, 'url');
  assert.equal(classifySpec('^1.0.0').type, 'registry');
  const git = classifySpec('github:owner/repo#v1');
  assert.equal(git.type, 'git');
  assert.equal(tarballUrlFor(git), 'https://codeload.github.com/owner/repo/tar.gz/v1');
  assert.deepEqual(parseRequest('lodash@4'), { name: 'lodash', spec: '4' });
  assert.equal(parseRequest('./local').name, null);
});

const tarHeader = (name, size, type = '0') => {
  const header = Buffer.alloc(512);
  header.write(name, 0);
  header.write('0000644\0', 100);
  header.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
  header.write(type, 156);
  header.write('ustar\0', 257);
  header.fill(' ', 148, 156);
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return header;
};

const tarball = (files) => {
  const parts = [];
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text);
    parts.push(tarHeader(name, body.length), body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(parts));
};

test('tarballs are unpacked with the leading directory stripped and unsafe paths rejected', async () => {
  const entries = await readTarEntries(new Uint8Array(tarball({ 'package/index.js': 'x', 'package/lib/a.js': 'y' })), { strip: 1 });
  assert.deepEqual(entries.map((entry) => entry.path).sort(), ['index.js', 'lib/a.js']);
  const unsafe = await readTarEntries(new Uint8Array(tarball({ 'package/../evil.js': 'x', 'package/ok.js': 'y' })), { strip: 1 });
  assert.deepEqual(unsafe.map((entry) => entry.path), ['ok.js']);
});

test('integrity is verified against sha512 and sha1', async () => {
  const bytes = new Uint8Array(Buffer.from('payload'));
  const sha512 = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
  assert.equal(await verifyIntegrity(bytes, { integrity: sha512 }), true);
  assert.equal(await verifyIntegrity(bytes, { shasum: createHash('sha1').update(bytes).digest('hex') }), true);
  assert.equal(await verifyIntegrity(bytes, { integrity: `sha512-${createHash('sha512').update('other').digest('base64')}` }), false);
});

test('.npmrc sets the registry, scoped registries and tokens', () => {
  const config = registryConfig(parseNpmrc('registry=https://r.example/\n@acme:registry=https://acme.example/\n//acme.example/:_authToken=abc\n'), {});
  assert.equal(config.registry.replace(/\/$/, ''), 'https://r.example');
  assert.equal(JSON.stringify(config).includes('acme.example'), true);
});

test('a tarball padded with trailing zero bytes still unpacks', async () => {
  const padded = Buffer.concat([tarball({ 'package/a.js': 'x'.repeat(5000) }), Buffer.alloc(3000)]);
  const entries = await readTarEntries(new Uint8Array(padded), { strip: 1 });
  assert.deepEqual(entries.map((entry) => entry.path), ['a.js']);
});

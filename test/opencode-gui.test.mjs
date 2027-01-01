import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { interfaceFiles, PIN, routed } from '../scripts/opencode-gui.mjs';
import { freshShell } from './support/shell-engine.mjs';

const binaryWith = (files) => {
  const packed = Object.entries(files).map(([name, text]) => [name, brotliCompressSync(Buffer.from(text))]);
  let offset = 0;
  const index = Object.fromEntries(packed.map(([name, bytes]) => {
    const at = [offset, bytes.length];
    offset += bytes.length;
    return [name, at];
  }));
  const head = Buffer.from(JSON.stringify(index));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(head.length);
  return Buffer.concat([Buffer.from('\x7fELF machine code'), length, head, ...packed.map(([, bytes]) => bytes), Buffer.from('more of the binary')]);
};

test("the web interface is read out of opencode's binary without running it", () => {
  const files = interfaceFiles(binaryWith({ LICENSE: 'MIT', 'index.html': '<!doctype html>', 'assets/app.css': 'body{}' }));
  assert.deepEqual(files.map(([name, bytes]) => [name, String(bytes)]), [['LICENSE', 'MIT'], ['index.html', '<!doctype html>'], ['assets/app.css', 'body{}']]);
});

test('a binary that lays its files out differently, or names one outside them, stops the build', () => {
  assert.throws(() => interfaceFiles(Buffer.from('no interface here')), /not where it was/);
  assert.throws(() => interfaceFiles(binaryWith({ LICENSE: 'MIT', '../escaped.js': 'x' })), /names a file/);
  assert.throws(() => interfaceFiles(binaryWith({ LICENSE: 'MIT', '/etc/escaped': 'x' })), /names a file/);
  const short = binaryWith({ LICENSE: 'MIT', 'a.js': 'a'.repeat(100) });
  assert.throws(() => interfaceFiles(short.subarray(0, short.length - 'more of the binary'.length - 3)), /a\.js runs past the end/);
});

test('the page routes its requests before opencode asks for anything', () => {
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><script type="module" src="boot.js"></script>';
  const page = routed(html);
  assert.ok(page.indexOf('../../../opencode/gui.js') > 0 && page.indexOf('../../../opencode/gui.js') < page.indexOf('boot.js'));
  assert.throws(() => routed('<!doctype html><html></html>'), /no longer starts/);
});

test("the web interface is the version of the page's own opencode server", () => {
  const server = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'scripts', 'opencode-pin', 'package.json'), 'utf8'));
  const pin = JSON.parse(readFileSync(PIN, 'utf8'));
  const versions = Object.entries(server.dependencies).filter(([name]) => name.startsWith('@opencode/')).map(([, version]) => version);
  assert.deepEqual([...new Set(versions)], [pin.version]);
  assert.ok(pin.url.endsWith(`-${pin.version}.tgz`));
});

test("the web interface's server gets the shell's environment as its commands would", async () => {
  const { shell, run, home } = await freshShell('gui-environment');
  await run('export KEPT=yes GONE=soon; unset GONE');
  const env = shell.engine.environment();
  assert.equal(env.KEPT, 'yes');
  assert.equal(env.GONE, undefined);
  assert.ok(env.PATH.startsWith(`${home}/node_modules/.bin:`));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { parse } from 'acorn';
import { rewritePackageSpecifiers, startRelay } from '../src/relay.js';

const ENTRIES = ['web/terminal.js', 'web/machine-host.js', 'web/gm-sdk.js'];

const specifiers = (source) => {
  const found = [];
  const walk = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (/^(?:Import|ExportNamed|ExportAll)Declaration$|^ImportExpression$/.test(node.type) && node.source?.type === 'Literal') found.push(node.source.value);
    for (const value of Object.values(node)) for (const child of Array.isArray(value) ? value : [value]) if (child && typeof child === 'object') walk(child);
  };
  walk(parse(source, { ecmaVersion: 'latest', sourceType: 'module' }));
  return found;
};

test('every module the unbuilt page and its workers load through the relay resolves without an import map', async () => {
  const relay = await startRelay({ port: 0, log: () => {} });
  try {
    const seen = new Map();
    const bare = [];
    const queue = ENTRIES.map((entry) => new URL(entry, relay.url).href);
    while (queue.length) {
      const url = queue.shift();
      if (seen.has(url)) continue;
      const response = await fetch(url);
      seen.set(url, response.status);
      if (!response.ok) continue;
      assert.match(response.headers.get('content-type'), /javascript/, url);
      for (const specifier of specifiers(await response.text())) {
        if (/^\.{0,2}\//.test(specifier)) queue.push(new URL(specifier, url).href);
        else if (!/^(?:data|blob|https?):/.test(specifier)) bare.push(`${new URL(url).pathname}: ${specifier}`);
      }
    }
    assert.deepEqual(bare, []);
    assert.deepEqual([...seen].filter(([, status]) => status !== 200), []);
    assert.ok([...seen.keys()].some((url) => new URL(url).pathname === '/gm-lib/src/browser/index.js'));
    assert.ok(seen.size > 50, `walked ${seen.size} modules`);
  } finally {
    await relay.close();
  }
});

test('importing the relay or the web host leaves the process handlers for uncaught errors alone', () => {
  const probe = "const count = () => process.listenerCount('uncaughtException') + process.listenerCount('unhandledRejection'); const before = count(); await import('./src/relay.js'); await import('./src/web-host.js'); process.stdout.write(JSON.stringify([before, count()]));";
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', probe], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }), '[0,0]');
});

test('the relay maps package subpaths through the package exports and leaves unknown ones bare', () => {
  assert.equal(rewritePackageSpecifiers(`import { createKernel } from 'unkernel';`), `import { createKernel } from '/unkernel/dist/web.mjs';`);
  assert.equal(rewritePackageSpecifiers(`import { a } from 'gm-lib';\nconst b = import("gm-lib/browser-core");\nimport 'gm-lib/testing';`), `import { a } from '/gm-lib/src/index.js';\nconst b = import("/gm-lib/src/browser/core.js");\nimport '/gm-lib/src/testing/fake-provider.js';`);
  assert.equal(rewritePackageSpecifiers(`import x from 'gm-lib/nope'; const s = 'gm-lib';`), `import x from 'gm-lib/nope'; const s = 'gm-lib';`);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.TZ = 'UTC';
globalThis.self ??= globalThis;
globalThis.Buffer = (await import('../web/shims/buffer.js')).Buffer;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? new Response(readFileSync(new URL(url)), { headers: { 'content-type': String(url).endsWith('.wasm') ? 'application/wasm' : 'text/plain' } }) : realFetch(url));

const { createShell } = await import('../web/bash-shell.js');
const { mkdirSync } = await import('../web/shims/fs.js');

const groups = JSON.parse(readFileSync(new URL('./fixtures/shell-cases.json', import.meta.url), 'utf8'));

for (const [group, [title, sets]] of Object.entries(groups).entries()) {
  test(`the page shell keeps the output compared with GNU bash and its tools: ${title}`, async () => {
    for (const [at, cases] of sets.entries()) {
      const folder = `/workspace/cases-${group}-${at}`;
      mkdirSync(folder, { recursive: true });
      const shell = await createShell();
      for (const { script, output } of cases) {
        assert.equal((await shell.run(`cd ${folder} && { ${script}\n} 2>&1`)).output.replaceAll(folder, 'DIR'), output, script);
      }
    }
  });
}

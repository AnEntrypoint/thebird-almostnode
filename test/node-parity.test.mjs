import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.TZ = 'UTC';
globalThis.self ??= globalThis;
globalThis.Buffer = (await import('../web/shims/buffer.js')).Buffer;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? new Response(readFileSync(new URL(url))) : realFetch(url));

const { createShell } = await import('../web/bash-shell.js');
const { mkdirSync, writeFileSync } = await import('../web/shims/fs.js');

const programs = JSON.parse(readFileSync(new URL('./fixtures/node-parity.json', import.meta.url), 'utf8'));

mkdirSync('/tmp', { recursive: true });

for (const [title, { file, source, output }] of Object.entries(programs)) {
  test(`a node program in the page prints what Node 24 prints: ${title}`, async () => {
    const folder = `/workspace/parity-${file.replace(/\W/g, '-')}`;
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${folder}/${file}`, source);
    const shell = await createShell();
    const run = await shell.run(`mkdir -p ${folder}/work && cd ${folder}/work && node ../${file} 2>&1`);
    assert.equal(run.output, output);
  });
}

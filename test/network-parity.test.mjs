import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
globalThis.Buffer = (await import('../web/shims/buffer.js')).Buffer;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? new Response(readFileSync(new URL(url))) : realFetch(url));

const { createShell } = await import('../web/bash-shell.js');
const { mkdirSync, writeFileSync } = await import('../web/shims/fs.js');
const fixture = JSON.parse(readFileSync(new URL('./fixtures/network-parity.json', import.meta.url), 'utf8'));

const sectionsOf = (output) => {
  const text = output.replace(/boundary=-{24}\w{22}/g, 'boundary=B');
  const starts = [...text.matchAll(/--- (?=(?:curl|wget)(?: |\n))/g)].map(({ index }) => index);
  return starts.map((start, at) => {
    const section = text.slice(start, starts[at + 1]);
    const line = section.indexOf('\n');
    return { command: section.slice(4, line), output: section.slice(line + 1) };
  });
};

for (const { name, script, sections } of fixture.curl) {
  test(`curl and wget print what the real ones print against the same server: ${name}`, async () => {
    mkdirSync(`/workspace/network-${name}`, { recursive: true });
    writeFileSync('/workspace/network-server.js', fixture.server);
    writeFileSync(`/workspace/network-${name}.sh`, script);
    const shell = await createShell();
    const run = (command) => shell.run(command);
    await run(`cd /workspace/network-${name}; node ../network-server.js 4871 & sleep 0.3`);
    const { output } = await run(`PORT=4871 bash ../network-${name}.sh 2>&1`);
    await run('kill %1; wait');
    const made = sectionsOf(output);
    for (const [at, expected] of Object.entries(sections)) assert.equal(made[at].output, expected, made[at].command);
  });
}

for (const { name, script, output } of fixture.node) {
  test(`an http program in the page prints what Node 24 prints: ${name}`, async () => {
    mkdirSync('/workspace/network-node', { recursive: true });
    writeFileSync(`/workspace/network-node/${name}.js`, script);
    const shell = await createShell();
    const run = await shell.run(`cd /workspace/network-node; timeout 20 node ${name}.js 2>&1`);
    assert.equal(run.output, output);
  });
}

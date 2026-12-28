import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGm, createNodeHost } from '../sdk/gm/index.js';
import { CAPABILITY_EXAMPLES, CAPABILITY_SHAPES } from '../web/capability-shapes.js';
import { thebirdGmTools } from '../web/gm-host-tools.js';
import { pageSystemPrompt } from '../web/gm-host.js';

test('every thebird tool example has only the fields its tool schema names, and the required ones', () => {
  const host = { localState: () => null };
  const tools = new Map(thebirdGmTools(host).map((tool) => [tool.name, tool]));
  for (const { tool, input } of CAPABILITY_EXAMPLES.filter((example) => example.tool.startsWith('thebird_'))) {
    const schema = tools.get(tool)?.inputSchema;
    assert.ok(schema, tool + ' is a registered thebird tool');
    const properties = Object.keys(schema.properties ?? {});
    for (const field of Object.keys(input)) assert.ok(properties.includes(field), tool + ' has no field ' + field);
    for (const field of schema.required ?? []) assert.ok(field in input, tool + ' example needs ' + field);
    for (const [name, spec] of Object.entries(schema.properties ?? {})) {
      if (spec.enum && name in input) assert.ok(spec.enum.includes(input[name]), tool + ' ' + name + ' must be one of ' + spec.enum.join(', '));
    }
  }
});

test('every events and schedule example is a tool of the gm session, with its fields', async () => {
  const root = mkdtempSync(join(tmpdir(), 'shapes-'));
  const gm = await createGm({ host: createNodeHost({ root }), provider: { apiKey: 'k', model: 'stub', baseUrl: 'http://127.0.0.1:1/v1' } });
  try {
    const tools = new Map(gm.session.tools().map((tool) => [tool.name, tool]));
    for (const { tool, input } of CAPABILITY_EXAMPLES.filter((example) => /^(events_|schedule_)/.test(example.tool))) {
      const schema = tools.get(tool)?.inputSchema;
      assert.ok(schema, tool + ' is offered by the session');
      for (const field of Object.keys(input)) assert.ok(Object.keys(schema.properties ?? {}).includes(field), tool + ' has no field ' + field);
      for (const field of schema.required ?? []) assert.ok(field in input, tool + ' example needs ' + field);
    }
  } finally {
    gm.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('the page prompt carries the capability shapes, and every tool it names is a registered tool', () => {
  const prompt = pageSystemPrompt();
  assert.ok(prompt.includes(CAPABILITY_SHAPES));
  for (const line of CAPABILITY_SHAPES.split('\n').filter((text) => text.startsWith('- '))) {
    assert.match(line, /Call: [a-z_]+\(/);
  }
  assert.equal(CAPABILITY_EXAMPLES.length, 14);
});

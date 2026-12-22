import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CRAFT_CONFIG, ensureCraftApps, readCraftConfig } from '../src/craft-registry.js';

const withProject = async (work) => {
  const root = mkdtempSync(join(tmpdir(), 'thebird-craft-'));
  try {
    return await work(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test('servers that start on one project at the same time never read a half-written craft config', async () => {
  await withProject(async (root) => {
    await ensureCraftApps(root);
    const path = join(root, CRAFT_CONFIG);
    const config = JSON.parse(readFileSync(path, 'utf8'));
    config.apps.gridcraft.binary = '/opt/own/gridcraft-cli';
    writeFileSync(path, JSON.stringify(config));
    const seen = new Set();
    const startOften = async (delay) => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      for (let start = 0; start < 40; start++) seen.add((await ensureCraftApps(root)).gridcraft.binary);
    };
    await Promise.all(Array.from({ length: 8 }, (_, at) => startOften(at)));
    assert.deepEqual([...seen], ['/opt/own/gridcraft-cli']);
    assert.deepEqual(readdirSync(join(root, '.thebird')).sort(), ['craft', 'craft-apps.json']);
  });
});

test('a craft config that is not JSON is refused with its path, and a missing one gives the defaults', async () => {
  await withProject(async (root) => {
    assert.equal((await readCraftConfig(root)).pdfcraft.kind, 'pdf');
    await ensureCraftApps(root);
    writeFileSync(join(root, CRAFT_CONFIG), '');
    await assert.rejects(readCraftConfig(root), (error) => error.message.startsWith(`${join(root, CRAFT_CONFIG)} is not valid JSON: `));
  });
});

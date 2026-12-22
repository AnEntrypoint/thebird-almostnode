import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { openSandbox, until, wait } from './support/drive-sandbox.mjs';
import { createFakeDrive } from './support/fake-drive.mjs';

const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

const contents = (path) => {
  const info = statSync(path, { throwIfNoEntry: false });
  if (!info) return [];
  if (info.isFile()) return [readFileSync(path, 'utf8')];
  return readdirSync(path).flatMap((name) => contents(join(path, name)));
};

const seeds = (process.env.THEBIRD_SEEDS ?? '1,2,3,4').split(',').map(Number);

for (const seed of seeds) {
  test(`two machines and the Drive window change the same files at once, end up equal and lose nothing, seed ${seed}`, async (t) => {
    const next = random(seed);
    const pick = (list) => list[Math.floor(next() * list.length)];
    const drive = createFakeDrive({ latency: 2 });
    drive.quietFolders = seed % 2 === 0;
    const boxes = [await openSandbox(t, drive), await openSandbox(t, drive)];
    const names = ['a', 'b', 'c', 'd'];
    const folders = ['', 'x', 'y', 'x/z'];
    const written = [];
    const replaced = new Set();
    const text = () => {
      written.push(`text ${written.length}`);
      return written.at(-1);
    };
    const replace = (path) => contents(path).forEach((content) => replaced.add(content));
    const move = (from, to) => {
      if (contents(from).length === 0 || contents(to).length > 0) return;
      mkdirSync(join(to, '..'), { recursive: true });
      rmSync(to, { recursive: true, force: true });
      renameSync(from, to);
    };
    const local = ({ root }) => {
      const file = join(root, pick(folders), pick(names));
      const what = next();
      if (what < 0.5) {
        replace(file);
        mkdirSync(join(file, '..'), { recursive: true });
        writeFileSync(file, text());
      } else if (what < 0.65) {
        replace(file);
        rmSync(file, { force: true });
      } else if (what < 0.85) move(file, join(root, pick(folders), pick(names)));
      else if (what < 0.95) move(join(root, pick(['x', 'y'])), join(root, pick(['x', 'y', 'w'])));
      else {
        const folder = join(root, pick(['x', 'y']));
        replace(folder);
        rmSync(folder, { recursive: true, force: true });
      }
    };
    const remote = () => {
      const file = ['thebird/box', pick(folders), pick(names)].filter(Boolean).join('/');
      const what = next();
      const before = drive.find(file);
      if (before && what < 0.7) replaced.add(before.bytes.toString());
      if (what < 0.5) drive.write(file, text());
      else if (before && what < 0.7) drive.trash(file);
      else if (before) drive.rename(file, pick(names));
    };
    for (let step = 0; step < 60; step += 1) {
      if (next() < 0.3) remote();
      else local(pick(boxes));
      if (next() < 0.1) drive.offline = !drive.offline;
      if (next() < 0.4) await wait(next() * 250);
    }
    drive.offline = false;
    await wait(700);
    let differences;
    await until(async () => {
      const there = Object.entries(drive.tree('thebird/box')).map((entry) => JSON.stringify(entry));
      differences = (await Promise.all(boxes.map((box) => box.local()))).map((tree) => {
        const here = Object.entries(tree).map((entry) => JSON.stringify(entry));
        return { onlyHere: here.filter((entry) => !there.includes(entry)), onlyThere: there.filter((entry) => !here.includes(entry)) };
      });
      return differences.every(({ onlyHere, onlyThere }) => onlyHere.length + onlyThere.length === 0) && boxes.every(({ engine: { busy, state } }) => busy.size + state.waiting + state.coming === 0);
    }, () => `${boxes.map((box) => box.describe()).join('\n')}\n${JSON.stringify(differences)}`, 20_000);
    const kept = new Set(Object.values(drive.tree('thebird/box')));
    assert.deepEqual(written.filter((content) => !kept.has(content) && !replaced.has(content)), []);
    for (const box of boxes) assert.deepEqual(box.logged, []);
    for (const box of boxes) {
      const places = [...box.store.items.values()].map(({ base }) => base?.path).filter(Boolean);
      assert.equal(new Set(places).size, places.length);
    }
  });
}

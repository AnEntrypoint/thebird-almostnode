import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, before, test } from 'node:test';
import { gzipSync, zstdDecompressSync } from 'node:zlib';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { CHUNK } from '../desktop/craft/apps.js';
import { buildPage } from '../desktop/page.mjs';
import { finish, packNative, packWeb } from '../scripts/mirror-craft.mjs';
import { prepare } from '../scripts/prepare.mjs';
import { layeredPicture, nativeBuild, webBuild } from './support/craft-app.mjs';
import { servePages } from './support/pages-site.mjs';

const work = mkdtempSync(join(tmpdir(), 'thebird-craft-'));
const site = join(work, 'site');
const places = { site: join(site, 'craft'), guest: join(work, 'guest') };
const context = { asked: [] };

const put = (folder, files) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  return folder;
};
const publish = async (version, extra = {}) => {
  const packed = { version, ...await packWeb('gridcraft', put(webBuild(join(work, `web-${version}`), version), extra), places) };
  await finish({ gridcraft: packed }, places);
  return packed;
};
const listGuest = () => {
  const index = join(site, 'opt', 'index.json');
  const own = readdirSync(places.guest, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map(({ parentPath, name }, at) => {
    const file = join(parentPath, name);
    const { mode, size } = statSync(file);
    copyFileSync(file, join(site, 'opt', `own-${at}`));
    return [`craft/${relative(places.guest, file)}`, mode & 0o777, size, `own-${at}`];
  });
  const taken = new Set(own.map(([path]) => path));
  writeFileSync(index, JSON.stringify([...JSON.parse(readFileSync(index, 'utf8')).filter(([path]) => !/^craft\/.*-(cli|share)-/.test(path) && !taken.has(path)), ...own]));
};

const run = async (command, cwd = '/workspace') => {
  const { exitCode, stdout, stderr } = await context.page.evaluate(([line, cwd]) => KW.vm.exec('bash', ['-lc', line], { cwd }), [command, cwd]);
  assert.equal(exitCode, 0, `${command}: ${stderr}`);
  return stdout.trim();
};
const until = async (holds, what) => {
  for (const end = Date.now() + 60_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 100))) if (await holds()) return;
  throw new Error(`it did not happen in a minute: ${what}`);
};
const app = () => context.page.frameLocator('iframe[title="GridCraft"]');
const text = () => app().getByRole('textbox');
const press = (name) => app().getByRole('button', { name }).click();
const answer = (name) => context.page.locator('dialog[open]').getByRole('button', { name }).click();
const shows = (wanted) => until(async () => await text().inputValue() === wanted, wanted);
const holds = (path, wanted) => until(async () => await run(`cat ${path}`) === wanted, `${path} with ${wanted}`);
const titled = (title) => until(() => context.page.evaluate((wanted) => KW.wm.list().some((win) => win.title === `${wanted} \u2013 GridCraft`), title), title);
const version = () => app().locator('meta[name="version"]').getAttribute('content');
const taken = () => context.asked.splice(0).sort();
const namesOf = ({ files }, paths) => paths.map((path) => files[path][0]).sort();
const again = async (shown, file = 'notes.csv') => {
  await context.page.evaluate(() => KW.wm.close('craft-gridcraft-1'));
  await context.page.locator('iframe[title="GridCraft"]').waitFor({ state: 'hidden' });
  await run(`gridcraft ${file}`);
  await shows(shown);
};

before(async () => {
  await buildPage({ ...await prepare(), base: '/thebird-almostnode/', out: site });
  await packNative('gridcraft', '1.0', nativeBuild(join(work, 'native')), places);
  context.packed = await publish('1.0');
  listGuest();
  context.pages = await servePages(site, '/thebird-almostnode/', (url) => !(context.offline && url.includes('/craft/')));
  context.browser = await chromium.launchPersistentContext(join(work, 'profile'), { channel: 'chrome', viewport: { width: 1280, height: 800 } });
  context.browser.setDefaultTimeout(300_000);
  await context.browser.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
      return options?.failIfMajorPerformanceCaveat ? null : getContext.call(this, kind, options);
    };
    if (navigator.gpu) navigator.gpu.requestAdapter = async () => null;
  });
  context.browser.on('request', (request) => request.url().includes('/craft/store/') && context.asked.push(request.url().split('/').pop()));
  context.page = await context.browser.newPage();
  await context.page.goto(context.pages.url);
  await context.page.waitForFunction(() => globalThis.KW?.vm);
  await run('until [ -e /run/thebird/booted ]; do sleep 0.2; done', '/');
});

after(async () => {
  await context.browser?.close();
  await context.pages?.close();
  rmSync(work, { recursive: true });
});

test('a file is kept once, without the forms a server makes itself', () => {
  const { files, start } = context.packed;
  assert.deepEqual(Object.keys(files).sort(), ['app-1.0.js', 'app.ico', 'engine.wasm', 'help/last.txt', 'help/one.txt', 'help/two.txt', 'index.html']);
  assert.deepEqual(start.toSorted(), ['app-1.0.js', 'engine.wasm', 'index.html']);
  assert.equal(files['help/one.txt'][0], files['help/two.txt'][0]);
  assert.equal(readdirSync(join(places.site, 'store')).length, 6);
});

test('nothing is loaded before a program in the machine opens a file, and then only what the start needs', async () => {
  assert.deepEqual(taken(), []);
  await run("printf 'a,1\\n' > notes.csv && open notes.csv");
  await shows('a,1\n');
  await titled('notes.csv');
  assert.deepEqual(taken(), namesOf(context.packed, context.packed.start));
});

test('a browser that draws without the graphics card is told how to turn it on, until the line is dismissed', async () => {
  const line = context.page.locator('p', { hasText: 'Use graphics acceleration when available' });
  await line.waitFor();
  assert.equal(await context.page.locator('.wm-body[data-app="terminal"]').evaluate((element) => getComputedStyle(element).backdropFilter), 'none');
  await line.getByRole('button', { name: 'Dismiss' }).click();
  await line.waitFor({ state: 'detached' });
});

test('a change is saved to the file that was opened', async () => {
  await text().fill('a,2\n');
  await titled('\u2022 notes.csv');
  await press('Save');
  await titled('notes.csv');
  await holds('notes.csv', 'a,2');
  assert.equal(await run('ls'), 'notes.csv');
});

test('a file that another program changed is replaced only when the user says so', async () => {
  await text().fill('a,3\n');
  await run("printf 'other\\n' > notes.csv");
  await press('Save');
  await answer('Cancel');
  await titled('\u2022 notes.csv');
  assert.equal(await run('cat notes.csv'), 'other');
  await press('Save');
  await answer('Replace');
  await holds('notes.csv', 'a,3');
});

test('the app opens the files of the machine, and a name that two files share asks where to save', async () => {
  const list = context.page.getByLabel('Files in /workspace');
  const choose = async (path) => {
    await press('Open');
    await list.selectOption(path);
    await context.page.getByRole('button', { name: 'Open', exact: true }).click();
  };
  await run("mkdir -p more .hidden && printf 'b,1\\n' > more/other.csv && printf 'c,1\\n' > more/notes.csv && touch more/picture.png .hidden/kept.csv");
  await press('Open');
  await list.waitFor();
  assert.deepEqual(await list.locator('option').allTextContents(), ['more/notes.csv', 'more/other.csv', 'notes.csv']);
  await context.page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await choose('/workspace/more/other.csv');
  await shows('b,1\n');
  await titled('other.csv');
  await text().fill('b,2\n');
  await press('Save');
  await holds('more/other.csv', 'b,2');

  await choose('/workspace/more/notes.csv');
  await shows('c,1\n');
  await text().fill('c,2\n');
  await press('Save');
  assert.equal(await context.page.getByLabel('Save as').inputValue(), '/workspace/more/notes.csv');
  await context.page.getByRole('button', { name: 'Save', exact: true }).click();
  await answer('Replace');
  await holds('more/notes.csv', 'c,2');
  assert.equal(await run('cat notes.csv'), 'a,3');
});

test('changes that could not be saved stay marked, and can be taken out of the machine', async () => {
  await again('a,3\n');
  await text().fill('a,5\n');
  await run('chmod 555 .');
  await press('Save');
  const [download] = await Promise.all([context.page.waitForEvent('download'), context.page.getByRole('button', { name: 'Download' }).click()]);
  assert.equal(readFileSync(await download.path(), 'utf8'), 'a,5\n');
  await titled('\u2022 notes.csv');
  assert.equal(await run('chmod 755 . && cat notes.csv'), 'a,3');
});

test('a file goes back in its own kind when the app itself saves another', async () => {
  await run("printf 'd\\t1\\n' > table.tsv");
  await context.page.evaluate(() => KW.wm.close('craft-gridcraft-1'));
  await answer('Close');
  await again('d\t1\n', 'table.tsv');
  await text().fill('d\t2\n');
  await press('Save');
  await holds('table.tsv', 'tsv: d\t2');
  await titled('table.tsv');
  assert.equal(await run('ls *.xlsx 2>/dev/null || true'), '');
});

test('a layered picture becomes a PNG with its transparency, and a JPEG with its camera data', async () => {
  const code = `data:text/javascript,${encodeURIComponent(readFileSync(new URL('../desktop/craft/convert.js', import.meta.url), 'utf8'))}`;
  const [png, jpeg] = await context.page.evaluate(async ([code, picture]) => {
    const { CONVERTS } = await import(code);
    return Promise.all(['png', 'jpg'].map(async (ending) => {
      const bytes = new Uint8Array(await CONVERTS.photocraft[ending](globalThis, Uint8Array.from(picture).buffer));
      const paper = new OffscreenCanvas(2, 2).getContext('2d');
      paper.drawImage(await createImageBitmap(new Blob([bytes])), 0, 0);
      return { start: String.fromCharCode(...bytes.subarray(0, 16)), colors: [...paper.getImageData(0, 0, 2, 2).data] };
    }));
  }, [code, [...layeredPicture('camera data!')]]);
  assert.deepEqual(png.colors.slice(0, 4), [255, 0, 0, 255]);
  for (const [at, wanted] of [20, 220, 40, 128].entries()) assert.ok(Math.abs(png.colors[4 + at] - wanted) <= 1, `${png.colors}`);
  assert.deepEqual([png.colors[11], png.colors[15]], [0, 0]);
  assert.equal(jpeg.start, '\xff\xd8\xff\xe1\0\x14Exif\0\0came');
  assert.ok(jpeg.colors.slice(8).every((part) => part > 200), `${jpeg.colors}`);
});

test('a film from FilmCraft becomes an MP4 with its pictures and its sound, and stops when the user cancels', async () => {
  const { outputFiles: [{ text: code }] } = await build({ entryPoints: [new URL('../desktop/craft/film.js', import.meta.url).pathname], bundle: true, format: 'esm', write: false });
  const film = await context.page.evaluate(async (code) => {
    const { makeMp4 } = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    const second = 254_016_000_000;
    const step = second * 1001 / 24_000;
    const start = 3 * second;
    const silence = [0xff, 0xf1, 0x4c, 0x80, 2, 0x1f, 0xfc, 0x21, 0, 0x49, 0x90, 2, 0x19, 0, 0x23, 0x80];
    const parts = new Map();
    const app = {
      execute: async (_id, { path, settings: { format }, startTime, endTime }) => {
        const number = Math.round((startTime - start) / step);
        const paper = new OffscreenCanvas(128, 72);
        const pen = paper.getContext('2d');
        pen.fillStyle = number < 12 ? '#c02020' : '#2020c0';
        pen.fillRect(0, 0, 128, 72);
        parts.set(path, format === 'aac' ? Uint8Array.from(Array(Math.ceil((endTime - startTime) / second * 48_000 / 1024) + 1).fill(silence).flat()) : new Uint8Array(await (await paper.convertToBlob()).arrayBuffer()));
        return { result: { path } };
      },
      readFile: async (path) => parts.get(path),
    };
    const wanted = { frames: 24, output: { fps: '23.976', targetKbps: 500, keyframeDistance: 48 }, range: { start }, settings: { includeAudio: true } };
    const told = [];
    const bytes = await makeMp4(app, wanted, (done) => told.push(done), new AbortController().signal);
    const stop = new AbortController();
    const cancelled = await makeMp4(app, wanted, (done) => done === 2 && stop.abort(), stop.signal).catch(({ name }) => name);
    const video = Object.assign(document.createElement('video'), { src: URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' })), muted: true });
    const paper = new OffscreenCanvas(1, 1).getContext('2d');
    const drawn = () => {
      paper.drawImage(video, 0, 0, 1, 1);
      return [...paper.getImageData(0, 0, 1, 1).data];
    };
    const colors = [];
    for (const [time, wanted] of [[0.25, [192, 32, 32]], [0.75, [32, 32, 192]]]) {
      video.currentTime = time;
      await new Promise((resolve, reject) => Object.assign(video, { onseeked: resolve, onerror: () => reject(video.error) }));
      const near = (color) => wanted.every((part, channel) => Math.abs(color[channel] - part) < 12);
      for (const end = performance.now() + 10_000; !near(drawn()) && performance.now() < end;) await new Promise((resolve) => setTimeout(resolve, 10));
      colors.push([near(drawn()), `${drawn()} at ${time} s`]);
    }
    const sound = await new OfflineAudioContext(2, 1, 48_000).decodeAudioData(bytes.slice(0));
    return { told: told.length, cancelled, size: [video.videoWidth, video.videoHeight], seconds: video.duration, colors, sound: [sound.numberOfChannels, sound.duration] };
  }, code);
  assert.deepEqual([film.told, film.cancelled, film.size, film.sound[0]], [24, 'AbortError', [128, 72], 2]);
  assert.ok(Math.abs(film.seconds - 24 * 1001 / 24_000) < 0.05, `${film.seconds} seconds`);
  assert.ok(Math.abs(film.sound[1] - film.seconds) < 0.05, `${film.sound[1]} seconds of sound`);
  for (const [right, color] of film.colors) assert.ok(right, color);
});

test('the next start takes nothing from the site', async () => {
  await again('a,3\n');
  assert.deepEqual(taken(), []);
});

test('a window that is opened again goes on where it was', async () => {
  await app().locator('body').evaluate(() => (window.marked = 'kept'));
  await again('a,3\n');
  assert.equal(await app().locator('body').evaluate(() => window.marked), 'kept');
  assert.equal(await context.page.locator('iframe[title="GridCraft"]').count(), 1);
  await again('b,2\n', 'more/other.csv');
  assert.equal(await app().locator('body').evaluate(() => window.marked), undefined);
  await again('a,3\n');
  await context.page.evaluate(() => {
    KW.wm.close('craft-gridcraft-1');
    return KW.openApp('craft-gridcraft');
  });
  await text().waitFor();
  await again('a,3\n');
});

test('an update takes only what changed, and the open window keeps its version', async () => {
  const packed = await publish('1.1');
  await again('a,3\n');
  await until(() => context.asked.length === 2, 'the update');
  assert.deepEqual(taken(), namesOf(packed, ['index.html', 'app-1.1.js']));
  assert.equal(await version(), '1.0');
  await text().fill('a,4\n');
  await press('Save');
  await holds('notes.csv', 'a,4');
  await titled('notes.csv');
  await until(async () => {
    await again('a,4\n');
    return await version() === '1.1';
  }, 'the start of the new version');
  assert.deepEqual(taken(), []);
});

test('a file longer than a part arrives whole', async () => {
  const big = Buffer.concat([Buffer.alloc(CHUNK, 1), Buffer.alloc(CHUNK, 2), Buffer.alloc(5, 3)]);
  const { files } = await publish('1.2', { 'help/big.bin': big });
  assert.equal(files['help/big.bin'][3].length, 3);
  await until(async () => {
    await again('a,4\n');
    return await version() === '1.2';
  }, 'the start of the version with the long file');
  const [length, ends] = await app().locator('body').evaluate(async () => {
    const bytes = new Uint8Array(await (await fetch('help/big.bin')).arrayBuffer());
    return [bytes.length, [bytes[0], bytes[bytes.length >> 1], bytes.at(-1)]];
  });
  assert.deepEqual([length, ends], [big.length, [1, 2, 3]]);
});

test('what an older worker cached is taken from the site again, and still starts when the site cannot be reached', async () => {
  const cached = (older) => context.page.evaluate(async (older) => {
    const cache = await caches.open('craft');
    const address = new URL('craft/gridcraft/', location.href).href;
    const { version } = await (await cache.match(address)).json();
    return Promise.all([address, `${address}${version}/`].map(async (key) => {
      const build = await (await cache.match(key)).json();
      if (older) {
        for (const file of Object.values(build.files)) file.length = 3;
        await cache.put(key, Response.json(build));
      }
      return Object.values(build.files).every((file) => file.length === 4);
    }));
  }, older);
  const asks = (path) => app().locator('body').evaluate(async (_, path) => {
    const response = await fetch(path);
    return [response.status, await response.text()];
  }, path);

  context.offline = true;
  assert.deepEqual(await cached(true), [false, false]);
  await again('b,2\n', 'more/other.csv');
  assert.equal((await asks('help/one.txt'))[0], 503);
  assert.deepEqual(await cached(), [false, false]);
  context.offline = false;
  assert.deepEqual(await asks('help/one.txt'), [200, 'the same text']);
  assert.deepEqual(await cached(), [true, true]);
  await cached(true);
  await again('a,4\n');
  assert.deepEqual(await cached(), [true, true]);
  assert.deepEqual(await asks('help/last.txt'), [200, 'help of 1.2']);
});

test('a page that unpacks its program itself gets it unpacked by the mirror, without the names in it', async () => {
  const section = (name, size) => Buffer.from([0, name.length + size + 1, name.length, ...Buffer.from(name), ...Buffer.alloc(size, 'x')]);
  const module = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]);
  const wasm = Buffer.concat([module, section('name', 40), section('kept', 4)]);
  const lean = Buffer.concat([module, section('kept', 4)]);
  const site = join(work, 'unpacked');
  const held = ({ files }, path) => Buffer.concat(files[path][3].map((part) => zstdDecompressSync(readFileSync(join(site, 'store', part)))));

  const inline = await packWeb('figcraft', put(join(work, 'inline'), {
    'index.html': `<!doctype html><script type="module">await init({ module_or_path: new Response((await fetch('./app_bg.wasm.bin', {integrity: 'sha384-x'})).body.pipeThrough(new DecompressionStream('gzip')), {headers: {'Content-Type': 'application/wasm'}}) });</script><link rel="preload" href="./app_bg.wasm.bin" integrity="sha384-x" as="fetch">`,
    'app_bg.wasm.bin': gzipSync(wasm),
  }), { site });
  assert.deepEqual(Object.keys(inline.files).sort(), ['app_bg.wasm', 'index.html']);
  assert.deepEqual(inline.start.sort(), ['app_bg.wasm', 'index.html']);
  assert.deepEqual(held(inline, 'app_bg.wasm'), lean);
  assert.equal(held(inline, 'index.html').toString(), `<!doctype html><script type="module">await init({ module_or_path: './app_bg.wasm' });</script><link rel="preload" href="./app_bg.wasm" as="fetch">`);

  const packed = gzipSync(wasm);
  const split = await packWeb('photocraft', put(join(work, 'split'), {
    'index.html': `<!doctype html><link rel="preload" href="./app-web-boot-ab12_bg.wasm"><script type="module">\nimport init, * as bindings from './app-web-boot-ab12.js';\nconst wasm = await init({ module_or_path: './app-web-boot-ab12_bg.wasm' });\n</script>`,
    'app-web-boot-ab12.js': 'boot',
    'app-web-boot-ab12_bg.wasm': module,
    'app/parts.txt': 'parts 1\napp-web-0f.part-aa\napp-web-0f.part-ab\n',
    'app/app-web-0f.part-aa': packed.subarray(0, 10),
    'app/app-web-0f.part-ab': packed.subarray(10),
    'app/app-web.js': 'app',
  }), { site });
  assert.deepEqual(Object.keys(split.files).sort(), ['app/app-web.js', 'app/app-web_bg.wasm', 'index.html']);
  assert.deepEqual(held(split, 'app/app-web_bg.wasm'), lean);
  assert.match(held(split, 'index.html').toString(), /from '\.\/app\/app-web\.js';\nconst wasm = await init\(\{ module_or_path: '\.\/app\/app-web_bg\.wasm' \}\)/);
  assert.doesNotMatch(held(split, 'index.html').toString(), /boot/);

  await assert.rejects(packWeb('figcraft', put(join(work, 'unknown'), { 'index.html': "<script>new DecompressionStream('gzip')</script>" }), { site }), /new way/);
});

test('the machine knows the app, and unpacks its command line program when it is first used', async () => {
  assert.equal(await run('cat /run/thebird/craft.log'), '');
  assert.match(await run('cat ~/.local/share/applications/mimeinfo.cache'), /text\/csv=ai\.storyteller\.gridcraft\.desktop/);
  assert.equal(await run('ls ~/.cache/craft 2>/dev/null || true'), '');
  assert.equal(await run('gridcraft-cli one two'), '2 files: one two');
  assert.equal(await run('ls ~/.cache/craft'), 'gridcraft-cli-1.0');
  assert.equal(await run('base64 -w0 ~/.cache/craft/gridcraft-cli-1.0'), readFileSync(join(work, 'native', 'bin', 'gridcraft-cli'), 'base64'));
  assert.equal(await run('wc -l < /opt/thebird/craft/gridcraft-cli-1.0'), '4');
});

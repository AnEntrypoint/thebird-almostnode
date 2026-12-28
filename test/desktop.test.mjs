import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { buildPage } from '../desktop/page.mjs';
import { prepare } from '../scripts/prepare.mjs';
import { servePages } from './support/pages-site.mjs';

const BASE = '/thebird-almostnode/';
const OTHER_SITE = 'https://other.example';
const otherSite = () => context.browser.route(`${OTHER_SITE}/**`, (route) => route.fulfill({ body: `${route.request().method()} answered`, headers: { 'access-control-allow-origin': '*' } }));
const work = mkdtempSync(join(tmpdir(), 'thebird-desktop-'));
const site = join(work, 'site');
const context = { failures: [] };

before(async () => {
  await buildPage({ ...await prepare(), base: BASE, out: site });
  context.pages = await servePages(site, BASE);
  context.browser = await chromium.launchPersistentContext(join(work, 'profile'), { channel: 'chrome', viewport: { width: 1280, height: 800 } });
  context.browser.setDefaultTimeout(300_000);
});

after(async () => {
  await context.browser?.close();
  await context.pages?.close();
  rmSync(work, { recursive: true });
});

const digestOf = (path) => createHash('sha256').update(readFileSync(['guest', '.thebird/guest'].map((folder) => join(import.meta.dirname, '..', folder, path)).find(existsSync))).digest('hex').slice(0, 20);
const pieces = () => readdirSync(join(site, 'distros'), { recursive: true }).filter((path) => /\/\d+$/.test(path));
const screen = (page, text) => page.waitForFunction((wanted) => globalThis.KW?.screenText?.().includes(wanted), text);
const booted = async (page) => {
  await screen(page, 'Welcome to Debian');
  await page.waitForFunction(() => KW.vm);
  await run(page, 'until [ -e /run/thebird/booted ]; do sleep 0.2; done');
};
const visit = async (page, address = '') => {
  await page.goto(new URL(address, context.pages.url).href);
  await booted(page);
};
const run = async (page, command) => {
  const { exitCode, stdout, stderr } = await page.evaluate((line) => KW.vm.exec('bash', ['-lc', line]), command);
  assert.equal(exitCode, 0, `${command}: ${stderr}`);
  return stdout.trim();
};
const launch = async (page, title) => {
  await page.bringToFront();
  await page.keyboard.press('Control+Shift+O');
  await page.locator('#launcher input').fill(title);
  await page.locator('#launcher').getByRole('option', { name: title }).first().click();
};

test('the old address boots the desktop to a shell on a server that sends no headers, and the old caches go', async () => {
  const page = context.page = await context.browser.newPage();
  page.on('console', (message) => /\.erofs: .* failed/.test(message.text()) && context.failures.push(message.text()));
  await page.goto(`${context.pages.url}licenses.md`);
  await page.evaluate(() => caches.open('thebird-site-precache'));
  await page.evaluate((pieces) => Promise.all(pieces.map(async (piece) => (await fetch(piece, { headers: { range: 'bytes=0-99999' } })).arrayBuffer())), pieces().map((piece) => `${context.pages.url}distros/${piece}`));
  await visit(page, 'terminal.html');
  assert.equal(page.url(), context.pages.url);
  assert.equal(await page.evaluate(() => crossOriginIsolated), true);
  assert.ok(!(await page.evaluate(() => caches.keys())).includes('thebird-site-precache'));
  await page.keyboard.type('echo $((6 * 7)) from $(uname -s) | tee /workspace/kept\n');
  await screen(page, '42 from Linux');
});

test('a file is still there after a reload', async () => {
  const { page } = context;
  await run(page, 'sync');
  await visit(page);
  assert.equal(await run(page, 'cat /workspace/kept'), '42 from Linux');
});

test('a reload takes away what the earlier agent scripts left in front of the programs of the site', async () => {
  const { page } = context;
  const old = '~/.local/share/agents/opencode';
  await run(page, `mkdir -p ~/.local/bin ${old}/bin && touch ${old}/package.json && printf '#!/bin/sh\\n' > ${old}/bin/opencode && chmod +x ${old}/bin/opencode && ln -s ${old}/bin/opencode ~/.local/bin/opencode && sync`);
  assert.equal(await run(page, 'command -v opencode'), '/home/user/.local/bin/opencode');
  await visit(page);
  assert.equal(await run(page, `for i in $(seq 100); do [ -e ${old} ] || break; sleep 0.2; done; command -v opencode; [ -e ${old} ] || [ -L ~/.local/bin/opencode ] || echo gone`), '/usr/local/bin/opencode\ngone');
});

test('a visit gets the newest version of the site, also while the browser still has the one before', async () => {
  const page = await context.browser.newPage();
  const address = `${context.pages.url}licenses.md`;
  await page.goto(address);
  appendFileSync(join(site, 'licenses.md'), '\nthe next version\n');
  await page.goto('about:blank');
  await page.goto(address);
  assert.match(await page.textContent('body'), /the next version/);
  await page.close();
});

test('a slow connection is waited for, and a script that cannot be loaded is reported', async (t) => {
  const held = [/\/assets\/main-/, /\/assets\/boot-.*js/].map((script) => ({ script, asked: Promise.withResolvers(), arrive: Promise.withResolvers() }));
  let refused;
  const network = await servePages(site, BASE, async (url) => {
    const waited = held.find(({ script }) => script.test(url));
    waited?.asked.resolve();
    await waited?.arrive.promise;
    return !refused?.test(url);
  });
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(async () => {
    await browser.close();
    await network.close();
  });
  const page = await browser.newPage();
  await page.clock.install();
  await page.goto(network.url, { waitUntil: 'commit' });
  for (const { asked, arrive } of held) {
    await asked.promise;
    await page.clock.fastForward('10:00');
    assert.deepEqual(await page.evaluate(() => KW.errors), []);
    arrive.resolve();
  }
  await page.waitForFunction(() => KW.started);
  refused = /\/assets\/main-/;
  const newcomer = await browser.newPage();
  await newcomer.goto(network.url, { waitUntil: 'commit' });
  await newcomer.locator('#boot-error').getByText("Couldn't start").waitFor();
});

test('the machine reads its whole disk and its tools from a site whose version tags differ from answer to answer', async () => {
  const [, digest] = /-(\w{16})\.erofs/.exec(pieces()[0]);
  assert.equal((await run(context.page, 'sudo sha256sum /dev/wda')).slice(0, 16), digest);
  const tools = (await context.page.evaluate(() => fetch('opt/index.json').then((answer) => answer.json()))).filter(([, , size]) => size > 2 ** 20 && size < 2 ** 24);
  assert.ok(tools.length > 0);
  assert.equal(await run(context.page, `cd /opt/thebird && sha256sum ${tools.map(([path]) => path).join(' ')} | cut -c1-20`), tools.map(([path]) => digestOf(path)).join('\n'));
  assert.deepEqual(context.failures, []);
});

test('the files of the earlier thebird are copied into the workspace once, and none is replaced', async () => {
  const { page } = context;
  await page.evaluate(async () => {
    const put = async (path, body) => {
      const names = path.split('/');
      let folder = await navigator.storage.getDirectory();
      for (const name of names.slice(0, -1)) folder = await folder.getDirectoryHandle(name, { create: true });
      const writer = await (await folder.getFileHandle(names.at(-1), { create: true })).createWritable();
      await writer.write(body);
      await writer.close();
    };
    await put('thebird-workspace/workspace/kept', 'older');
    await put('thebird-workspace/workspace/notes/what\uf05c003f.sh', 'echo "from the earlier site"');
    await put('thebird-workspace/.thebird/links.json', JSON.stringify([['/workspace/link', 'notes/what?.sh']]));
    await put('thebird-workspace/.thebird/attrs.json', JSON.stringify([['/workspace/notes/what?.sh', { mode: 0o755, mtimeMs: 1.6e12 }]]));
  });
  const copied = 'until sudo test -e /var/lib/thebird/old-workspace; do sleep 0.2; done';
  await visit(page, '');
  assert.equal(await run(page, `${copied}; /workspace/link; stat -c '%a %U %Y' '/workspace/notes/what?.sh'; cat /workspace/kept`), 'from the earlier site\n755 user 1600000000\n42 from Linux');
  await run(page, 'rm -r /workspace/notes /workspace/link; sync');
  await visit(page, '');
  assert.equal(await run(page, `${copied}; sleep 3; ls /workspace`), 'kept');
});

test('a file of the tools is asked for again when the network drops', async () => {
  const { browser, page } = context;
  let asked = 0;
  await browser.route('**/opt/*.md', (route) => (++asked < 3 ? route.abort() : route.continue()));
  assert.equal(await run(page, 'head -n 2 /opt/thebird/freefall/skill/SKILL.md'), '---\nname: desktop');
  assert.equal(asked, 3);
});

test('when the site has a newer version, a program whose file is gone waits, and the page offers a reload', async () => {
  const { browser, page } = context;
  const gone = /\/(distros|opt)\//;
  const offer = page.locator('#toast[data-show]').filter({ hasText: 'newer version' });
  for (const file of ['/opt/thebird/conda/bin/conda', '/usr/share/perl/5.40.1/perl5db.pl']) {
    await browser.route(gone, (route) => route.fulfill({ status: 404 }));
    const read = run(page, `sync; echo 3 | sudo tee /proc/sys/vm/drop_caches; cat ${file} | wc -c`);
    await offer.getByRole('button', { name: 'Reload' }).waitFor();
    await browser.unroute(gone);
    assert.match(await read, /\n\d{3,}$/);
    await offer.waitFor({ state: 'hidden' });
  }
});

test('a program in the machine reaches another site through the page', async () => {
  const { page } = context;
  await otherSite();
  assert.equal(await run(page, `curl -sS ${OTHER_SITE}/a`), 'GET answered');
});

test('a request waits for a network that is still starting', async () => {
  await otherSite();
  assert.equal(await run(context.page, `sudo ip -n page link set eth0 down; sudo ip neigh flush dev eth0; (sleep 8; sudo ip -n page link set eth0 up) & curl -sS ${OTHER_SITE}/late`), 'GET answered');
});

test('a machine with a connection to the outside is not at rest', async () => {
  const program = `import socket, subprocess
rest = lambda: subprocess.run(["/opt/thebird/boot/rest"]).returncode
server = socket.create_server(("127.0.0.1", 0))
local = socket.create_connection(server.getsockname())
while rest(): pass
outside = socket.create_connection(("10.0.2.2", 80))
print(rest())`;
  assert.equal(await run(context.page, `python3 -c '${program}'`), '1');
});

test('a machine that the page is downloading for is not at rest', async (t) => {
  const { browser, page } = context;
  const { promise, resolve: answer } = Promise.withResolvers();
  await browser.route('https://registry.npmjs.org/**', (route) => promise.then(() => route.abort()));
  t.after(async () => {
    answer();
    await browser.unroute('https://registry.npmjs.org/**');
  });
  const rest = 'sudo /opt/thebird/boot/rest; echo $?';
  assert.equal(await run(page, `until [ $(${rest}) = 0 ]; do :; done; n=npm; setsid $n-package waiting > /dev/null 2>&1 < /dev/null & echo $! > /tmp/taking; sleep 1; ${rest}`), '1');
  answer();
  assert.equal(await run(page, `while kill -0 $(cat /tmp/taking) 2> /dev/null; do sleep 0.2; done; until [ $(${rest}) = 0 ]; do :; done; echo rested`), 'rested');
});

test('a suspended machine goes on with its programs, its tools and its network', async () => {
  const { page } = context;
  await run(page, 'setsid sleep 100000 > /dev/null 2>&1 < /dev/null & echo $! > /tmp/sleeper');
  await page.evaluate(() => KW.suspend());
  await page.goto(context.pages.url);
  await page.waitForFunction(() => globalThis.KW?.vm);
  assert.equal(await run(page, 'ps -o comm= -p $(cat /tmp/sleeper); head -n 1 /opt/thebird/boot/boot.sh'), 'sleep\n#!/bin/bash');
  assert.equal(await run(page, `curl -sS --retry 30 --retry-delay 1 --retry-all-errors ${OTHER_SITE}/resumed`), 'GET answered');
});

test('the machine also runs on the thread of the page', async () => {
  const { browser } = context;
  const page = await browser.newPage();
  await visit(page, '?worker=0&sandbox=inline');
  assert.equal(await run(page, `curl -sS ${OTHER_SITE}/inline`), 'GET answered');
  await page.close();
});

test('a full browser: programs hear that the disk is full and keep what was written, deleting makes room, and a reload finds every file', async () => {
  const { browser } = context;
  await otherSite();
  const page = await browser.newPage();
  await visit(page, '?sandbox=small');
  const quota = await browser.newCDPSession(page);
  const { origin } = new URL(page.url());
  const leave = async (megabytes) => quota.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: megabytes && await page.evaluate(async (more) => (await navigator.storage.estimate()).usage + more, megabytes * 2 ** 20) });
  const wrong = () => run(page, 'sudo dmesg | grep -ciE "i/o error|aborted journal|remounting" || true');

  await leave(400);
  await run(page, 'head -c 40M /dev/urandom > ~/first; md5sum ~/first > ~/sum; sync; until [ $(stat -f -c %a /data) -lt 100000 ]; do sleep 0.2; done');
  assert.equal(await run(page, 'head -c 900M /dev/zero | tr "\\\\0" x 2>&1 > ~/much | grep -o "No space left on device"; sync'), 'No space left on device');
  assert.equal(await wrong(), '0');
  await visit(page, '?sandbox=small');
  assert.equal(await run(page, `curl -sS ${OTHER_SITE}/full 2>&1; echo; md5sum --quiet -c ~/sum; rm ~/much; until echo kept > ~/note; do sleep 0.2; done; cat ~/note`), 'GET answered\nkept');

  await leave(20);
  const writing = run(page, 'said=$(seq 99999999 | head -c 200M | tee ~/late 2>&1 >/dev/null | grep -o "No space left on device"); sync; size=$(stat -c %s ~/late); seq 99999999 | head -c $size | cmp - ~/late && [ "$said" -o $size = 209715200 ]');
  await page.getByText('This browser has no room left').first().waitFor();
  await leave();
  await writing;
  assert.equal(await wrong(), '0');
  await page.close();
});

test('a named sandbox has files of its own until it is deleted', async () => {
  const { browser, page } = context;
  await launch(page, 'Sandboxes');
  await page.locator('#sandboxes').getByRole('textbox').fill('work-a1b2');
  const [other] = await Promise.all([browser.waitForEvent('page'), page.locator('#sandboxes').getByRole('button', { name: 'Create' }).click()]);
  await booted(other);
  assert.equal(new URL(other.url()).search, '?sandbox=work-a1b2');
  assert.equal(await run(other, 'cat /run/thebird/sandbox'), 'work-a1b2');
  assert.equal(await run(other, 'ls /workspace'), '');
  await run(other, 'echo other > /workspace/other');
  assert.ok(!(await run(page, 'ls /workspace')).includes('other'));

  const row = page.locator('#sandboxes li', { hasText: 'work-a1b2' });
  await row.getByText('open in another tab').waitFor();
  await other.close();
  await row.getByRole('button', { name: 'Delete' }).waitFor();
  await page.evaluate(async () => {
    const disk = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('kwdisk')).getDirectoryHandle('thebird-work-a1b2-v1');
    const held = await (await disk.getFileHandle('meta')).createWritable();
    setTimeout(() => held.abort(), 3000);
  });
  await row.getByRole('button', { name: 'Delete' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
  await row.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(async () => Array.fromAsync((await (await navigator.storage.getDirectory()).getDirectoryHandle('kwdisk')).keys()).then((names) => names.sort())), ['thebird-default-v1', 'thebird-small-v1']);
});

test('a program in the machine opens an app of the launcher, and a service shows its page in a window', async () => {
  const { page } = context;
  assert.match(await run(page, 'open-app nothing 2>&1 || true'), /no such app/);
  assert.match(await run(page, 'open-app'), /^freddie: Freddie\. /m);
  await run(page, 'open-app freddie');
  await page.frameLocator('iframe[title="Freddie"]').getByRole('textbox').first().waitFor();
  assert.match(await run(page, 'curl -sS http://127.0.0.1:7272/'), /<title>/);
});

test('npm and npx start with their code compiled, and a new Python environment has a pip that works', async () => {
  const { page } = context;
  const lib = '/usr/local/lib/node_modules/npm/lib';
  const program = `const { readFileSync } = require("node:fs"); const { Script } = require("node:vm"); console.log(new Script(readFileSync("${lib}/all.js", "latin1"), { filename: "${lib}/all.js", cachedData: readFileSync("${lib}/all.bin") }).cachedDataRejected)`;
  assert.equal(await run(page, `node -e '${program}'`), 'false');
  const project = 'mkdir -p "/workspace/a project" && cd "/workspace/a project"';
  assert.equal(await run(page, `${project} && npm init -y > /dev/null && npm pkg set scripts.say="echo \\$npm_package_name" && npm run -s say && npx -c 'npm pkg get version'`), 'a-project\n"1.0.0"');
  const pip = 'site-packages/pip/__init__.py';
  assert.match(await run(page, `${project} && python3 -m venv .venv && .venv/bin/pip --version`), /^pip \S+ from \/workspace\/a project\/\.venv\//);
  assert.equal(await run(page, `${project} && stat -c %Y .venv/lib/python3*/${pip} /usr/share/python-wheels/pip-*/${pip} | uniq | wc -l`), '1');
  assert.equal(await run(page, `${project} && .venv/bin/pip uninstall -y pip > /dev/null && find .venv -name '*pip*'`), '');
});

test('g++ takes the prepared iostream, and the program works', async () => {
  const program = "printf '#include <iostream>\\nint main() { std::cout << __cplusplus; }' > /tmp/a.cc";
  for (const [options, printed] of [['', 201703], ['-O2 -Wall', 201703], ['-std=c++17', 201703], ['-std=c++20 -O3', 202002], ['-std=c++23', 202302]]) {
    const said = await run(context.page, `${program}; g++ ${options} -H /tmp/a.cc -o /tmp/a 2>&1 | grep -c '^! .*iostream.gch'; /tmp/a`);
    assert.equal(said, `${options === '-std=c++23' ? 0 : 1}\n${printed}`);
  }
});

test('the text editor fills a menu when it is opened, and what is in it works', async () => {
  const { page } = context;
  const kept = (setting) => run(page, `until grep -q ${setting} ~/.config/dconf/user; do sleep 0.2; done`);
  const press = async (...keys) => {
    for (const key of keys) {
      await page.keyboard.press(key);
      await page.waitForTimeout(300);
    }
  };
  await page.bringToFront();
  await run(page, 'echo text > /workspace/menus.txt; setsid -f mousepad /workspace/menus.txt > /dev/null 2>&1 < /dev/null');
  await page.waitForFunction(() => KW.wm.list().some(({ title }) => title.includes('menus.txt')));
  await page.waitForTimeout(1500);
  await press('Alt+d', 'w');
  await kept('word-wrap');
  await press('Alt+v', 'c', 'ArrowDown', 'Enter');
  await kept('color-scheme');
  await run(page, 'pkill -x mousepad');
});

test('an agent works in a window: it types and clicks what it can name, asks before it presses Enter, deletes, discards or clicks the unknown, does a whole task and stops when told', async () => {
  const { page } = context;
  const desktop = (command) => run(page, `gm desktop ${command}`).then(JSON.parse);
  const act = async (...lines) => (await desktop(`act ${lines.map((line) => `'${line}'`).join(' ')}`)).lines;
  const note = () => run(page, 'cat /workspace/note.txt');
  const answer = (name) => page.locator('dialog[open]', { hasText: 'An agent asks' }).getByRole('button', { name, exact: true }).click();
  const allowed = async (...lines) => (await Promise.all([act(...lines), answer('Allow')]))[0];
  const unasked = async (...lines) => {
    for (const line of await act(...lines)) assert.match(line, / \(ok\)$/);
  };
  const spot = async (title) => {
    const tops = JSON.parse(await run(page, 'echo | python3 -I /opt/thebird/freefall/elements.py'));
    const surfaces = await page.locator('canvas[data-wland]').evaluateAll((canvases) => canvases.map((canvas) => canvas.getBoundingClientRect().toJSON()));
    for (const top of tops) {
      const element = top.elements.find((each) => each.title === title);
      const fitting = element && surfaces.filter(({ width, height }) => width >= top.w - 1 && height >= top.h - 1 && width <= top.w + 64 && height <= top.h + 64).sort((one, other) => one.width - other.width)[0];
      if (fitting) return `${Math.round(fitting.x + element.x + element.w / 2)} ${Math.round(fitting.y + element.y + element.h / 2)}`;
    }
    return assert.fail(`no element ${title} in ${JSON.stringify(tops)}`);
  };
  const PLAN = 'press ctrl+a\nwait 1500\n---\ntype "by the planner"\npress ctrl+s\nwait 500\n---\ndone "saved"\n';

  await page.bringToFront();
  assert.match(await run(page, 'until [ -e ~/.claude/skills/desktop ]; do sleep 0.2; done; cat ~/.claude/skills/desktop/SKILL.md ~/.agents/skills/desktop/SKILL.md'), /^name: desktop$/m);
  assert.match(await run(page, 'agent-browser skills get core'), /agent-browser snapshot/);
  assert.equal(await run(page, '/opt/thebird/freefall/open'), 'Bulk Rename\nMousepad\nThunar File Manager');
  await run(page, `echo first > /workspace/note.txt; printf '%s' '${PLAN}' > /tmp/plan; FREEFALL_FAKE_SCRIPT_FILE=/tmp/plan setsid -f freefall serve --host 127.0.0.1 --port 8765 --provider fake:plan > /tmp/freefall.log 2>&1 < /dev/null; until [ -S ~/.freefall/control-8765.sock ]; do sleep 0.2; done`);

  await act('open "/workspace/note.txt"', 'wait 1000', 'press ctrl+end', 'wait 1500');
  assert.equal(await run(page, 'pgrep -l Xwayland || true'), '');
  await act('type "Größe: ñ € 😀"', 'press ctrl+s', 'wait 500');
  assert.equal(await note(), 'first\nGröße: ñ € 😀');

  const observe = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'windows', arguments: { tool: 'desktop', arguments: { op: 'observe' } } } });
  const { result } = JSON.parse(await run(page, `coproc desktop-mcp; echo '${observe}' >&\${COPROC[1]}; head -1 <&\${COPROC[0]}`));
  assert.deepEqual(result.content.map(({ type }) => type).sort(), ['image', 'text']);
  assert.equal(await run(page, 'jq -r .mcpServers.desktop.command ~/.claude.json'), 'desktop-mcp');

  const [refused] = await Promise.all([act('type "one\\ntwo"', 'press ctrl+s', 'wait 500'), answer('Do not allow')]);
  assert.match(refused[0], /denied/);
  assert.equal(await note(), 'first\nGröße: ñ € 😀');
  await Promise.all([act('type "one\\ntwo"', 'press ctrl+s', 'wait 500'), answer('Allow')]);
  assert.equal(await note(), 'first\nGröße: ñ € 😀one\ntwo');

  const place = () => page.locator('canvas[data-wland]').first().boundingBox();
  const drag = (...at) => `drag ${at.map(Math.round).join(' ')}`;
  const before = await place();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await unasked(`click ${Math.round(before.x + 60)} ${Math.round(before.y + 98)}`, 'wait 1500', 'press home', 'type "0"', 'press ctrl+s', 'wait 500');
  assert.equal(await note(), '0first\nGröße: ñ € 😀one\ntwo');
  const menu = await spot('Edit');
  await unasked(`click ${menu}`, 'wait 1500');
  const [deleting] = await Promise.all([act(`click ${await spot('Delete Selection')}`), answer('Do not allow')]);
  assert.match(deleting[0], /denied/);
  await unasked('press escape', 'wait 500');
  await unasked(`click ${Math.round(before.x + 60)} ${Math.round(before.y + 98)}`, 'wait 1500');
  await unasked('type "x"', 'wait 500');
  await unasked(`click ${await spot('Close')}`, 'wait 1500');
  const [discarding] = await Promise.all([act(`click ${await spot("Don't Save")}`), answer('Do not allow')]);
  assert.match(discarding[0], /denied: target is/);
  await unasked(`click ${await spot('Cancel')}`, 'wait 1000');
  await unasked('press ctrl+z', 'press ctrl+s', 'wait 500');
  assert.equal(await note(), '0first\nGröße: ñ € 😀one\ntwo');
  const title = [before.x + before.width / 2, before.y + 41];
  await allowed(drag(...title, title[0] + 60, title[1] + 30), 'wait 500');
  const { x, y, width, height } = await place();
  assert.deepEqual([x - before.x, y - before.y], [60, 30]);
  await allowed(drag(x + width / 2, y + height / 2, x, y), 'press ctrl+x', 'press ctrl+s', 'wait 500');
  assert.equal(await note(), '');

  const { task_id: id } = await desktop('run_task "write it again"');
  assert.equal((await desktop(`task_status ${id}`)).state, 'done');
  assert.equal(await note(), 'by the planner');

  const working = run(page, `gm desktop act 'wait 9000' 'press ctrl+a' 'press Delete' 'press ctrl+s' 2>&1 || true`);
  await page.getByTitle('Desktop agent: Working').waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.match(await working, /interrupted/);
  assert.equal(await note(), 'by the planner');

  await run(page, 'seq 400 > /workspace/long.txt');
  const began = Date.now();
  await act('open "/workspace/long.txt"', 'wait 1000');
  assert.ok(Date.now() - began < 20_000, 'a file that opens in a tab is noticed');
  const view = await place();
  const middle = `${Math.round(view.x + view.width / 2)} ${Math.round(view.y + view.height / 2)}`;
  await unasked(`scroll ${middle} 0 1200`, 'wait 500', `click ${middle}`, 'wait 1000', 'press home', 'hold shift', 'press end', 'release shift', 'press ctrl+x', 'press ctrl+s', 'wait 500');
  assert.ok(Number(await run(page, `sed -n '/^$/=' /workspace/long.txt`)) > 30, 'the line in the middle after scrolling is cut');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createKernel } from 'unkernel/node';
import { IMAGE, imageDir } from '../src/linux-image.js';
import { createAgents } from '../web/linux/agents.js';
import { bootMachine } from '../web/linux/boot.js';
import { createGuestFetch } from '../web/linux/guest-fetch.js';

const image = join(imageDir(), IMAGE);
const skip = existsSync(image) ? false : `no Linux image at ${image}: build it with scripts/linux-image/build.mjs`;
const root = join(import.meta.dirname, '..');

const fromDisk = async (url) => {
  const { pathname } = new URL(url);
  return readFile(pathname.startsWith('/web/') ? join(root, pathname) : join(root, 'node_modules', pathname)).catch(() => null);
};

const OLD = { '/': { type: 'dir' }, '/workspace': { type: 'dir' }, '/workspace/kept.txt': { type: 'file', text: 'from before\n' }, '/workspace/link': { type: 'symlink', to: 'kept.txt' } };
const old = {
  getattr: (path) => (OLD[path] ? { type: OLD[path].type, mode: 0o644 + (OLD[path].type === 'dir' ? 0o111 : 0), size: (OLD[path].text ?? OLD[path].to ?? '').length } : Promise.reject(Object.assign(new Error(path), { code: 'ENOENT' }))),
  readdir: (path) => Object.keys(OLD).filter((name) => name !== path && name.slice(0, name.lastIndexOf('/') || 1) === path).map((name) => ({ name: name.slice(name.lastIndexOf('/') + 1), type: OLD[name].type })),
  readlink: (path) => OLD[path].to,
  open: (path) => ({ read: (offset, length) => new TextEncoder().encode(OLD[path].text).subarray(offset, offset + length) }),
};

const until = async (holds) => {
  while (!holds()) await new Promise((resolve) => setTimeout(resolve, 50));
};

const LARGE = 'x'.repeat(3_000_000);
const transport = async (url, { method, body }) => {
  if (url.endsWith('/large')) return new Response(LARGE);
  if (url.endsWith('/missing')) return new Response('no', { status: 404 });
  if (url.endsWith('/blocked')) throw new TypeError('Failed to fetch');
  return new Response(`${method} ${url} ${body ? new TextDecoder().decode(body) : ''}\n`);
};

const boot = async (t) => {
  const lines = [];
  const machine = await bootMachine({ createKernel, options: { distro: image }, site: { base: 'http://site.test/web/machine-host.js', read: fromDisk }, old, transport, log: (line) => lines.push(line) });
  t.after(() => machine.vm.stop());
  t.after(() => process.env.LINUX_LOG && console.error(lines.join('\n')));
  return machine;
};

test('the Linux machine of the page: earlier files, file tools, shell calls, programs of the agent, servers and the page network', { skip }, async (t) => {
  const machine = await boot(t);
  const { vm } = machine;
  let servers = [];
  const changes = [];
  const agents = createAgents({ machine: Promise.resolve(machine), onServers: (ports) => (servers = ports), onFiles: (seen) => changes.push(...seen) });
  await agents.start();

  await t.test('an earlier workspace is copied in, links included', async () => {
    const { output } = await agents.bash('old', 'cat link; readlink link; stat -c %U . kept.txt');
    assert.equal(output, 'from before\nkept.txt\nuser\nuser\n');
  });

  await t.test('the file tools and the shell share the disk, and a change is reported once for the file', async () => {
    await agents.fsOp({ op: 'write', path: '/workspace/notes/a.txt', content: 'hi\n' });
    assert.equal((await agents.bash('cat', 'cat notes/a.txt')).output, 'hi\n');
    await until(() => changes.some(({ path }) => path.endsWith('/a.txt')));
    await agents.bash('mv', 'mv notes/a.txt notes/b.txt; mkdir -p x/node_modules; echo > x/node_modules/y');
    await until(() => changes.some(({ type }) => type === 'remove'));
    assert.equal((await agents.fsOp({ op: 'read', path: '/workspace/notes/b.txt' })).text, 'hi\n');
    assert.deepEqual([...new Set(changes.map(({ type, path }) => `${type} ${path}`))].toSorted(), ['remove /workspace/notes/a.txt', 'write /workspace/notes/a.txt', 'write /workspace/notes/b.txt']);
  });

  await t.test('each shell call is a fresh bash with its own exit status, and a cancelled one stops everything it started', async () => {
    assert.deepEqual(await agents.bash('one', 'export A=1; cd /; exit 3'), { output: '', exitCode: 3 });
    assert.equal((await agents.bash('two', 'echo "[$A] $PWD"')).output, '[] /workspace\n');
    const running = agents.bash('three', 'echo before; (sleep 1; echo late > /tmp/late) & sleep 60');
    await new Promise((resolve) => setTimeout(resolve, 400));
    agents.cancelBash('three');
    assert.match((await running).output, /^before\n/);
    assert.equal((await agents.bash('four', 'sleep 1.2; ls /tmp/late 2>/dev/null; pgrep -c sleep')).output, '0\n');
  });

  await t.test('run_code bodies of two tabs run in Node on the machine at once, each with the verbs of its own tab', async () => {
    const run = (tab) => agents.runCode({ id: 'same', body: 'return [process.arch, await page_title({ of: "tab" })]', format: 'cjs', names: ['page_title'] }, (id, name, args) => ({ tab, id, name, args }));
    for (const [at, reply] of (await Promise.all([run('a'), run('b')])).entries()) {
      assert.deepEqual([reply.ok, reply.value], [true, ['arm64', { tab: 'ab'[at], id: 'same', name: 'page_title', args: { of: 'tab' } }]]);
    }
  });

  await t.test('a server started in the background stays, is announced and answers with its cookies', async () => {
    await agents.bash('serve', 'node -e "require(\'http\').createServer((q, s) => { s.setHeader(\'set-cookie\', \'a=1\'); s.end(q.url + \' \' + q.headers.cookie); }).listen(4866)" > /tmp/log 2>&1 &');
    await until(() => servers.includes(4866));
    const { reply, cookies } = await createGuestFetch((port, how) => vm.connect(port, how))('http://localhost:4866/x', { method: 'GET' }, { cookies: 'b=2' });
    assert.deepEqual([await reply.text(), cookies], ['/x b=2', ['a=1']]);
    assert.equal((await vm.exec('fuser', ['-k', '4866/tcp'], { user: 'root' })).exitCode, 0);
    await until(() => !servers.includes(4866));
  });

  await t.test('the page answers the requests of the machine, and its programs trust the certificates', async () => {
    const bash = async (id, command) => (await agents.bash(id, command)).output;
    assert.equal(await bash('curl', 'curl -sS https://open.test/a; curl -sS http://open.test/b -d body; sudo curl -sS https://open.test/c'), 'GET https://open.test/a \nPOST http://open.test/b body\nGET https://open.test/c \n');
    assert.equal(await bash('large', 'curl -sS https://open.test/large | wc -c; curl -sS -o /dev/null -w "%{http_code}" https://open.test/missing'), `${LARGE.length}\n404`);
    assert.match(await bash('blocked', 'curl -sS https://closed.test/blocked'), /^thebird: the browser may not reach closed\.test/);
    assert.equal(await bash('programs', 'node -e "fetch(\'https://open.test/n\').then((r) => r.text()).then(console.log)"; python3 -c "import urllib.request; print(urllib.request.urlopen(\'https://open.test/p\').read().decode())"'), 'GET https://open.test/n \n\nGET https://open.test/p \n\n');
  });
});

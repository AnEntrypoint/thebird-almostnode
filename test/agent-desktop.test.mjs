import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createKernel, nodeFs } from 'unkernel/node';
import { unkernelPage } from '../scripts/prepare.mjs';
import { IMAGE, imageDir } from '../src/linux-image.js';

const root = join(import.meta.dirname, '..');
const image = join(imageDir(), IMAGE);

const until = async (holds, what, ms = 60_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 200))) if (await holds()) return;
  throw new Error(`it did not happen in ${ms} ms: ${await what()}`);
};

test('in the machine: an agent writes a file with a program in a window', { skip: existsSync(image) ? false : 'the image is not built', timeout: 600_000 }, async (t) => {
  await import('../scripts/guest/agent-desktop.mjs');
  const guest = mkdtempSync(join(tmpdir(), 'thebird-agent-desktop-'));
  t.after(() => rmSync(guest, { recursive: true }));
  for (const from of ['guest/boot', 'guest/agent-desktop', '.thebird/guest/agent-desktop']) cpSync(join(root, from), join(guest, from.split('guest/')[1]), { recursive: true });
  const vm = await createKernel({
    distro: image,
    worker: true,
    cpus: 2,
    memory: 1536,
    shm: true,
    mounts: { '/opt/thebird': { fs: nodeFs(guest), readOnly: true } },
  });
  t.after(() => vm.stop());
  const { createHeadless } = await import(join(unkernelPage(), 'web', 'node_modules', 'wland', 'dist', 'headless.mjs'));
  const compositor = await createHeadless({
    link: vm.vsock.listen(1023),
    width: 1280,
    height: 800,
    decorations: 'server',
    buffers: { open: ({ id }) => vm.shm.openId(id), view: () => null, read: async (file, offset, to) => void to.set(await file.read(offset, to.length)), close: (file) => void file.close() },
  });
  t.after(() => compositor.dispose());
  const run = async (user, command) => {
    const { exitCode, stdout, stderr } = await vm.exec('bash', ['-lc', command], { user });
    assert.equal(exitCode, 0, `${command}: ${stdout}${stderr}`);
    return stdout.trim();
  };
  const log = () => run('user', 'cat /run/thebird/agent-desktop.log');
  const agent = async (command) => {
    const start = performance.now();
    const { data } = JSON.parse(await run('user', `agent-desktop ${command}`));
    t.diagnostic(`${command}: ${Math.round(performance.now() - start)} ms`);
    return data;
  };
  const find = async (query) => (await agent(`find --app mousepad ${query} --timeout-ms 60000`)).matches[0].ref_id;

  await run('root', '/usr/lib/kw/bin/wland --boot; /opt/thebird/boot/boot.sh');
  await until(() => run('user', 'test -S "$XDG_RUNTIME_DIR/at-spi/bus" && echo yes || true'), log);
  assert.match(await run('user', 'cat ~/.claude/skills/agent-desktop/SKILL.md ~/.agents/skills/agent-desktop/SKILL.md'), /^name: agent-desktop$/m);
  assert.match(await run('user', 'agent-browser skills get core'), /agent-browser snapshot/);

  await run('user', 'touch /workspace/note.txt');
  await agent('launch mousepad --arg /workspace/note.txt --timeout 60000');
  const field = await find('--role textfield');
  await agent(`set-value ${field} 'written by an agent' --timeout-ms 60000`);
  assert.equal((await agent(`get ${field} --property value --timeout-ms 60000`)).value, 'written by an agent');
  await agent(`click ${await find('--role menu --name File')} --timeout-ms 60000`);
  await agent(`click ${await find('--role menuitem --name Save')} --timeout-ms 60000`);
  await until(() => run('user', 'grep -x "written by an agent" /workspace/note.txt || true'), () => run('user', 'cat /workspace/note.txt'));
});

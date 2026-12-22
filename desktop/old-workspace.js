import { MemoryFs } from 'unkernel-page/sdk.ts';

const STORE = 'thebird-workspace';
const COPIED = '/var/lib/thebird/old-workspace';
const MOUNT = '/run/thebird-old';
const ESCAPED = /\uf05c([0-9a-f]{4})/g;

const nameOf = (stored) => stored.replace(ESCAPED, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

const listOf = async (root, name) => {
  try {
    return JSON.parse(await (await (await (await root.getDirectoryHandle('.thebird')).getFileHandle(name)).getFile()).text());
  } catch (error) {
    if (error.name === 'NotFoundError') return [];
    throw error;
  }
};

const read = async (root) => {
  const fs = new MemoryFs({ workspace: {} });
  const walk = async (folder, path) => {
    for await (const [stored, handle] of folder.entries()) {
      const at = `${path}/${nameOf(stored)}`;
      if (handle.kind === 'directory') {
        fs.mkdirp(at);
        await walk(handle, at);
      } else {
        const file = await handle.getFile();
        fs.writeFile(at, new Uint8Array(await file.arrayBuffer()));
        fs.setattr(at, { mtimeMs: file.lastModified });
      }
    }
  };
  await walk(await root.getDirectoryHandle('workspace'), '/workspace');
  for (const [path, attributes] of await listOf(root, 'attrs.json')) if (fs.exists(path)) fs.setattr(path, attributes);
  for (const [path, target] of await listOf(root, 'links.json')) fs.writeLink(path, target);
  return fs;
};

export const importOldWorkspace = async (vm) => {
  const storage = await navigator.storage.getDirectory();
  const names = await Array.fromAsync(storage.keys());
  if (!names.includes(STORE) || (await vm.exec('test', ['-e', COPIED], { user: 'root' })).exitCode === 0) return;
  const mount = await vm.mount(MOUNT, await read(await storage.getDirectoryHandle(STORE)), { readOnly: true });
  const { exitCode, stderr } = await vm.exec('sh', ['-c', `rsync -a --ignore-existing ${MOUNT}/workspace/ /workspace/ && install -D /dev/null ${COPIED}`], { user: 'root' });
  await mount.unmount();
  if (exitCode !== 0) throw new Error(stderr.trim());
};

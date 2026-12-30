import { execFileSync } from 'node:child_process';
import * as real from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as virtual from './drive-disk.mjs';

const mirrors = new Map();
const mirrorOf = (dir) => {
  if (!mirrors.has(dir)) mirrors.set(dir, real.mkdtempSync(join(tmpdir(), 'thebird-drive-git-')));
  return mirrors.get(dir);
};
process.on('exit', () => {
  mirrors.forEach((at) => real.rmSync(at, { recursive: true, force: true }));
  real.rmSync(join(tmpdir(), `thebird-drive-arg-${process.pid}`), { force: true });
});

const side = (fs, top) => ({
  list() {
    const found = new Map();
    const walk = (at) => {
      for (const entry of fs.readdirSync(join(top, at), { withFileTypes: true })) {
        const path = join(at, entry.name);
        const file = join(top, path);
        if (entry.isSymbolicLink()) found.set(path, { kind: 'link', target: fs.readlinkSync(file) });
        else if (entry.isDirectory()) {
          found.set(path, { kind: 'folder' });
          walk(path);
        } else found.set(path, { kind: 'file', data: fs.readFileSync(file), exec: (fs.statSync(file).mode & 0o100) !== 0 });
      }
    };
    if (fs.existsSync(top)) walk('');
    return found;
  },
  write(path, { kind, target, data, exec }) {
    const file = join(top, path);
    if (kind === 'folder') return fs.mkdirSync(file, { recursive: true });
    if (kind === 'link') return fs.symlinkSync(target, file);
    fs.rmSync(file, { force: true });
    fs.writeFileSync(file, data);
    return fs.chmodSync(file, exec ? 0o755 : 0o644);
  },
  remove: (path) => fs.rmSync(join(top, path), { recursive: true, force: true }),
});

const same = (a, b) => b?.kind === a.kind && (a.kind === 'folder' || (a.kind === 'link' ? a.target === b.target : a.exec === b.exec && a.data.equals(b.data)));

const mirror = (from, to) => {
  const wanted = from.list();
  const held = to.list();
  for (const [path, entry] of [...held].reverse()) if (!wanted.has(path) || wanted.get(path).kind !== entry.kind || (entry.kind === 'link' && wanted.get(path).target !== entry.target)) to.remove(path);
  const now = to.list();
  for (const [path, entry] of wanted) if (!same(entry, now.get(path))) to.write(path, entry);
};

export const git = (dir, ...args) => {
  const at = mirrorOf(dir);
  const [here, there] = [side(virtual, dir), side(real, at)];
  virtual.mkdirSync(dir, { recursive: true });
  mirror(here, there);
  const borrowed = (arg) => {
    if (!arg.startsWith('/boxes/') || !virtual.existsSync(arg)) return arg;
    const file = join(tmpdir(), `thebird-drive-arg-${process.pid}`);
    real.writeFileSync(file, virtual.readFileSync(arg));
    return file;
  };
  try {
    return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args.map(borrowed)], { cwd: at, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: at, GIT_CONFIG_NOSYSTEM: '1' } });
  } finally {
    mirror(there, here);
  }
};

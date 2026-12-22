import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, rmSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { HOME } from './engine.js';
import { problem } from './google.js';
import { REPRODUCIBLE } from './tree.js';

const run = promisify(execFile);
const NAME = 'Settings and history of the programs.tgz';
const LEFT_OUT = [...REPRODUCIBLE, '.npm', './.conda', './.local/state/thebird', './.local/share/Trash', './workspace'].map((name) => `--exclude=${name}`);
const OUTPUT = { maxBuffer: 256 * 1024 ** 2 };

export const createHome = ({ folder, work, google, settings, top }) => {
  const packed = join(work, 'home.tgz');
  const tar = (...args) => run('tar', [...args, '--exclude-caches-all', '--one-file-system', '--sort=name', ...LEFT_OUT, '-C', folder, '.'], OUTPUT).catch((error) => {
    if (error.code !== 1) throw error;
    return error;
  });
  const tagOf = async () => createHash('sha1').update((await tar('-cvvf', '/dev/null')).stdout).digest('hex');

  return {
    async save() {
      const tag = await tagOf();
      if (tag === settings.get('home')?.tag) return false;
      mkdirSync(work, { recursive: true });
      await tar('-czf', packed);
      const handle = await open(packed);
      try {
        const { size } = await handle.stat();
        const read = async (from, length) => {
          const bytes = Buffer.allocUnsafe(length);
          return bytes.subarray(0, (await handle.read(bytes, 0, length, from)).bytesRead);
        };
        const { id: last, md5 } = settings.get('home') ?? {};
        const there = last && await google.find(last);
        const known = Boolean(there) && !there.trashed && there.md5Checksum === md5;
        const id = known ? last : await google.newId();
        let url = null;
        const file = await google.upload({ id, known, info: { mimeType: HOME, ...(known ? {} : { name: NAME, parents: [top()] }) }, size, read, progress() {}, session: { get: () => url, set: (value) => (url = value) } });
        settings.set('home', { id, tag, md5: file.md5Checksum, at: Date.now(), size });
        return true;
      } finally {
        await handle.close();
        rmSync(packed, { force: true });
      }
    },
    async restore({ id, md5 }) {
      mkdirSync(work, { recursive: true });
      await pipeline((await google.download(id)).body, createWriteStream(packed));
      const hash = createHash('md5');
      await pipeline(createReadStream(packed), hash);
      if (hash.digest('hex') !== md5) throw problem('changed', 'the saved settings did not arrive whole');
      const staged = `${packed}.d`;
      mkdirSync(staged, { recursive: true });
      await run('tar', ['-xzf', packed, '-C', staged], OUTPUT);
      await run('cp', ['-a', '--update=older', `${staged}/.`, folder]);
      rmSync(staged, { recursive: true });
      settings.set('home', { id, md5, tag: await tagOf(), at: Date.now(), size: statSync(packed).size });
      rmSync(packed, { force: true });
    },
  };
};

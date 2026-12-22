import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const VERSION = '0.45.1';

const PARTS = [
  {
    url: `https://registry.npmjs.org/@agent-browser/cli-linux-arm64-gnu/-/cli-linux-arm64-gnu-${VERSION}.tgz`,
    sha256: '1d3443581d2c1e6d8e25841235c8c32c22e4a6beb14be83df0400f4148e100a0',
    unpack: ['package/bin'],
  },
  {
    url: `https://registry.npmjs.org/agent-browser/-/agent-browser-${VERSION}.tgz`,
    sha256: 'a53242fcac9709ea795726da14d622a2dcdd11a7aa7c82749ce16511ce430526',
    unpack: ['package/LICENSE', 'package/skill-data'],
  },
];

const out = join(import.meta.dirname, '..', '..', '.thebird', 'guest', 'agent-browser', 'lib');
const stamp = join(out, 'VERSION');
const version = PARTS.map(({ sha256 }) => sha256).join('\n');

const download = async ({ url, sha256 }) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const got = createHash('sha256').update(bytes).digest('hex');
  if (got !== sha256) throw new Error(`${url} has the checksum ${got}, not ${sha256}`);
  return bytes;
};

if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== version) {
  const downloads = await Promise.all(PARTS.map(download));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  PARTS.forEach(({ unpack }, at) => execFileSync('tar', ['-xzf', '-', '-C', out, '--no-same-owner', '--strip-components=1', ...unpack], { input: downloads[at] }));
  writeFileSync(stamp, version);
}

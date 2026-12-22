import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DESKTOP = '1.4.1';
const BROWSER = '0.45.1';

const PARTS = [
  {
    program: 'agent-desktop',
    url: `https://github.com/vercel-labs/agent-desktop/releases/download/v${DESKTOP}/agent-desktop-v${DESKTOP}-aarch64-unknown-linux-gnu.tar.gz`,
    sha256: 'f249f9fe0ed4018eca51803b10d59a97daf9187c18c86d6b7d395b39f7dadc06',
    unpack: [],
  },
  {
    program: 'agent-desktop',
    url: `https://raw.githubusercontent.com/vercel-labs/agent-desktop/v${DESKTOP}/LICENSE`,
    sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
  },
  {
    program: 'agent-browser',
    url: `https://registry.npmjs.org/@agent-browser/cli-linux-arm64-gnu/-/cli-linux-arm64-gnu-${BROWSER}.tgz`,
    sha256: '1d3443581d2c1e6d8e25841235c8c32c22e4a6beb14be83df0400f4148e100a0',
    unpack: ['--strip-components=1', 'package/bin'],
  },
  {
    program: 'agent-browser',
    url: `https://registry.npmjs.org/agent-browser/-/agent-browser-${BROWSER}.tgz`,
    sha256: 'a53242fcac9709ea795726da14d622a2dcdd11a7aa7c82749ce16511ce430526',
    unpack: ['--strip-components=1', 'package/LICENSE', 'package/skill-data'],
  },
];

const out = join(import.meta.dirname, '..', '..', '.thebird', 'guest', 'agent-desktop', 'lib');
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
  PARTS.forEach(({ program, url, unpack }, at) => {
    const folder = join(out, program);
    mkdirSync(folder, { recursive: true });
    if (unpack) execFileSync('tar', ['-xzf', '-', '-C', folder, '--no-same-owner', ...unpack], { input: downloads[at] });
    else writeFileSync(join(folder, url.split('/').at(-1)), downloads[at]);
  });
  writeFileSync(stamp, version);
}

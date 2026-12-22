import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const VERSION = '1.4.1';
const BINARIES = {
  url: `https://github.com/vercel-labs/agent-desktop/releases/download/v${VERSION}/agent-desktop-v${VERSION}-aarch64-unknown-linux-gnu.tar.gz`,
  sha256: 'f249f9fe0ed4018eca51803b10d59a97daf9187c18c86d6b7d395b39f7dadc06',
};
const LICENSE = {
  url: `https://raw.githubusercontent.com/vercel-labs/agent-desktop/v${VERSION}/LICENSE`,
  sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
};

const out = join(import.meta.dirname, '..', '..', '.thebird', 'guest', 'agent-desktop', 'lib');
const stamp = join(out, 'VERSION');

const download = async ({ url, sha256 }) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const got = createHash('sha256').update(bytes).digest('hex');
  if (got !== sha256) throw new Error(`${url} has the checksum ${got}, not ${sha256}`);
  return bytes;
};

if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== VERSION) {
  const [binaries, license] = await Promise.all([BINARIES, LICENSE].map(download));
  mkdirSync(out, { recursive: true });
  execFileSync('tar', ['-xzf', '-', '-C', out, '--no-same-owner'], { input: binaries });
  writeFileSync(join(out, 'LICENSE'), license);
  writeFileSync(stamp, VERSION);
}

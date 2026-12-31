import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FREEFALL } from '../../web/freefall-pin.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const source = mkdtempSync(join(tmpdir(), 'thebird-freefall-source-'));
const git = (...args) => execFileSync('git', args, { cwd: source, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
try {
  git('init', '-q');
  git('fetch', '-q', '--depth', '1', FREEFALL.repo, FREEFALL.commit);
  git('-c', 'advice.detachedHead=false', 'checkout', '-q', 'FETCH_HEAD');
  const head = git('rev-parse', 'HEAD').trim();
  if (head !== FREEFALL.commit) throw new Error(`fetched ${head}, not the pinned commit ${FREEFALL.commit}`);
  const out = join(root, 'web', 'freefall', 'app');
  execFileSync('python3', ['-I', join(root, 'scripts', 'freefall', 'translate.py'), source, out], { stdio: 'inherit' });
  writeFileSync(join(out, 'PIN.json'), `${JSON.stringify({ commit: FREEFALL.commit })}\n`);
  copyFileSync(join(source, 'LICENSE'), join(root, 'web', 'freefall', 'LICENSE'));
} finally {
  rmSync(source, { recursive: true, force: true });
}

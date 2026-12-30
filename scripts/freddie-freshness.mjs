import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = process.env.FREDDIE_GITHUB_REPO ?? 'AnEntrypoint/freddie';
const WATCHED = ['framework/', 'packages/', 'apps/'];

export async function freddieChanges(commit, ref) {
  const headers = { accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
  const response = await fetch(`https://api.github.com/repos/${repo}/compare/${commit}...${ref}`, { headers });
  if (!response.ok) throw new Error(`compare ${commit.slice(0, 8)}...${ref}: ${response.status}`);
  const { status, ahead_by: ahead, files } = await response.json();
  return { status, ahead, total: files.length, changed: files.filter((file) => WATCHED.some((prefix) => file.filename.startsWith(prefix))) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [manifestPath, ...flags] = process.argv.slice(2);
  if (!manifestPath) throw new Error('usage: freddie-freshness.mjs <manifest.json> [--warn]');
  const ref = process.env.FREDDIE_REF ?? 'main';
  const { commit } = JSON.parse(readFileSync(join(process.cwd(), manifestPath), 'utf8'));
  const { status, ahead, total, changed } = await freddieChanges(commit, ref);
  const stale = changed.length > 0;
  console.log(`${manifestPath}: vendored ${commit.slice(0, 8)}, ${repo}@${ref} is ${status} by ${ahead} commit(s), ${changed.length} watched file(s) changed: ${stale ? 'STALE' : 'fresh'}`);
  if (stale && total >= 300) console.log('compare lists at most 300 files; the real count may be higher');
  if (stale && !flags.includes('--warn')) process.exitCode = 1;
}

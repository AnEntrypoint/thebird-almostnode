import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { listInstalledServers, upsertServer } from 'add-mcp';

const NAME = 'desktop';
const ALWAYS = ['claude-code', 'codex', 'cursor', 'fx', 'gemini-cli', 'github-copilot-cli', 'opencode'];

const file = join(homedir(), '.local', 'share', 'thebird', 'mcp-agents.json');
const told = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
const here = new Map((await listInstalledServers({ global: true })).map(({ agentType, servers }) => [agentType, servers.some(({ serverName }) => serverName === NAME)]));

for (const agent of new Set([...ALWAYS, ...here.keys()]).difference(new Set(told))) {
  const { success, error } = here.get(agent) ? { success: true } : upsertServer(agent, NAME, { command: 'desktop-mcp', args: [] });
  if (success) told.push(agent);
  else console.error(`${agent}: ${error}`);
}
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, `${JSON.stringify(told)}\n`);

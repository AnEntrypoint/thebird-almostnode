import { mkdirSync, writeFileSync } from './shims/fs.js';

const SERVER_ROOT = '/workspace/.thebird/servers';

export const startBackgroundServer = async (engine, { port, files, entry = 'server.js' }) => {
  if (engine.servers().includes(port)) return { port, reused: true };
  const dir = `${SERVER_ROOT}/${port}`;
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    const target = `${dir}/${name}`;
    mkdirSync(target.slice(0, target.lastIndexOf('/')), { recursive: true });
    writeFileSync(target, text);
  }
  const executor = engine.fork();
  await executor.ready();
  executor.setCwd(dir);
  const result = await executor.exec(`node ${entry}`);
  if (!engine.servers().includes(port)) throw new Error(`the background server did not listen on port ${port}: ${(result.stderr || result.stdout).trim().slice(0, 400)}`);
  return { port, reused: false };
};

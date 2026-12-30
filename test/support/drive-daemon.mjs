import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { flushFs } from '../../web/shims/fs.js';
import { mkdirSync, writeFileSync } from './drive-disk.mjs';
import { openSandbox, until } from './drive-sandbox.mjs';

const [mode, relay, folder, given] = process.argv.slice(2);
const { token, files } = JSON.parse(readFileSync(given, 'utf8'));
const through = (url, { headers, ...how } = {}) => fetch(relay, { ...how, headers: { ...headers, 'x-real-url': String(url) } });
mkdirSync('/boxes/daemon', { recursive: true });
const box = await openSandbox({ after() {} }, { token: () => token, tokenSeconds: 3600 }, { home: '/boxes/daemon', folder, fetch: through });

if (mode === 'prepare') {
  await box.stop();
  for (const [name, content] of Object.entries(files)) writeFileSync(box.path(name), content);
  await flushFs();
  process.exit(0);
}
if (mode === 'finish') {
  await until(async () => box.engine.busy.size === 0 && box.engine.state.waiting + box.engine.state.coming === 0 && isDeepStrictEqual(await box.local(), files), box.describe);
  await box.stop();
  process.stdout.write(JSON.stringify(await box.local()), () => process.exit(0));
} else process.stdout.write('ready\n');

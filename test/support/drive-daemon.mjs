import { openSandbox } from './drive-sandbox.mjs';

const [home, relay] = process.argv.slice(2);
const through = (url, { headers, ...how } = {}) => fetch(relay, { ...how, headers: { ...headers, 'x-real-url': String(url) } });
await openSandbox({ after() {} }, { find: () => null }, { home, fetch: through });
process.stdout.write('ready\n');

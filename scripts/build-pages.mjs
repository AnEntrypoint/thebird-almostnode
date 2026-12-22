import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildPage } from '../desktop/page.mjs';
import { prepare } from './prepare.mjs';

const { values: { base, out } } = parseArgs({ options: { base: { type: 'string', default: '/' }, out: { type: 'string', default: join(import.meta.dirname, '..', '_site') } } });
await buildPage({ ...await prepare(), base, out: resolve(out) });
console.log(`the site for ${base} is in ${resolve(out)}`);

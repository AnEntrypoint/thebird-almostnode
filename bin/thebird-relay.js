#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { startRelay } from '../src/relay.js';

const { values } = parseArgs({ options: { host: { type: 'string' }, port: { type: 'string', default: '4173' }, site: { type: 'string', default: join(import.meta.dirname, '..', '_site') } } });
if (!existsSync(join(values.site, 'index.html'))) throw new Error(`no site in ${values.site}: run npm run build`);
const { url } = await startRelay({ ...values, port: Number(values.port) });
console.log(`thebird: ${url}`);

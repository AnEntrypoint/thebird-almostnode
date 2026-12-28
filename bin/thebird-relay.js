#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { startRelay } from '../src/relay.js';

const APP = 'https://anentrypoint.github.io/thebird-almostnode/';
const { values } = parseArgs({ options: { host: { type: 'string' }, port: { type: 'string', default: '4173' }, site: { type: 'string', default: join(import.meta.dirname, '..', '_site') }, pair: { type: 'boolean' }, app: { type: 'string', default: APP } } });
const built = existsSync(join(values.site, 'index.html'));
if (!built && !values.pair) throw new Error(`no site in ${values.site}: run npm run build`);
const app = values.pair ? new URL(values.app) : undefined;
const pair = app && { origin: app.origin, token: randomBytes(32).toString('base64url') };
const relay = await startRelay({ host: values.host, port: Number(values.port), site: built ? values.site : undefined, pair });
if (built) console.log(`thebird: ${relay.url}`);
if (pair) console.log(`thebird: to give ${app.origin} a full network through this computer, open in Chrome, Edge or Firefox:

  ${app.origin}${app.pathname}#relay=${relay.port}.${pair.token}

Allow the page to reach your device when the browser asks. It reaches public addresses only, and only while this runs.
Whoever has the link can use this relay from a page of ${app.origin}; a new start makes a new one.
Safari does not let a page of the internet reach this computer: run thebird from here instead (npm run build, npm run serve).`);

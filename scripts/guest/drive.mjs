import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { THEBIRD_GOOGLE_CLIENT_ID: id, THEBIRD_GOOGLE_CLIENT_SECRET: secret, THEBIRD_GOOGLE_PICKER_CLIENT_ID: picker } = process.env;
const out = join(import.meta.dirname, '..', '..', '.thebird', 'guest', 'drive');

if (id && !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) throw new Error('THEBIRD_GOOGLE_CLIENT_ID is not a client ID of Google: see docs/google-drive.md');
if (id && !secret) throw new Error('THEBIRD_GOOGLE_CLIENT_SECRET is missing: see docs/google-drive.md');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'client.json'), `${JSON.stringify(id ? { id, secret, picker } : null)}\n`);

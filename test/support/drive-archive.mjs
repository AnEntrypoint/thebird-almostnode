import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const made = process.env.THEBIRD_ARCHIVE === undefined;
export const archiveFolder = process.env.THEBIRD_ARCHIVE ??= mkdtempSync(join(tmpdir(), 'thebird-archive-'));
if (made) process.on('exit', () => rmSync(archiveFolder, { recursive: true, force: true }));

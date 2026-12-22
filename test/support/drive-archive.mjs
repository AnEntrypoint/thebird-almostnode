import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const archiveFolder = mkdtempSync(join(tmpdir(), 'thebird-archive-'));
process.env.THEBIRD_ARCHIVE = archiveFolder;
process.on('exit', () => rmSync(archiveFolder, { recursive: true, force: true }));

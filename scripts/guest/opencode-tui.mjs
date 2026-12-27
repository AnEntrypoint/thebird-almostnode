import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { FILES, tuiBuild, tuiKey, tuiVersion } from '../../src/opencode-tui.js';

const out = join(import.meta.dirname, '..', '..', '.thebird', 'guest', 'opencode-tui');

const build = await tuiBuild();
rmSync(out, { recursive: true, force: true });
if (build) {
  mkdirSync(out, { recursive: true });
  for (const name of FILES) copyFileSync(join(build, name), join(out, name));
} else console.warn(`opencode's terminal interface ${tuiVersion()} is not built or released: the site keeps the line chat (bash scripts/opencode-tui/build.sh .thebird/opencode-tui/${tuiKey()})`);

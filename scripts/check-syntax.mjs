import { execFile } from 'node:child_process';
import { globSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = promisify(execFile);
const queue = globSync('{bin,examples,scripts,sdk,src,test,web}/**/*.{js,mjs}', { cwd: root })
  .map((file) => file.split(sep).join('/'))
  .filter((file) => !file.startsWith('web/vendor/') && !file.includes('node_modules/'));
const total = queue.length;
let failed = 0;

const drain = async () => {
  for (let file = queue.pop(); file; file = queue.pop()) {
    try {
      await run(process.execPath, ['--check', file], { cwd: root });
    } catch (error) {
      failed += 1;
      process.stderr.write(error.stderr || `${file}: ${error.message}\n`);
    }
  }
};

await Promise.all(Array.from({ length: availableParallelism() }, drain));
console.log(`${total} files checked, ${failed} with syntax errors`);
process.exitCode = failed ? 1 : 0;

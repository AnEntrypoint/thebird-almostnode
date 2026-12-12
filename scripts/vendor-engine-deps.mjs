import { fileURLToPath } from 'node:url';
import { runCli } from './engine-bundle.mjs';

if (process.argv[1] === fileURLToPath(import.meta.url)) await runCli('engine-deps');

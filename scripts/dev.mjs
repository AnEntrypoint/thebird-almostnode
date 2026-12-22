import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { servePage } from '../desktop/page.mjs';
import { fetchReleased, IMAGE, imageDir, imageKey } from '../src/linux-image.js';
import { unkernelPage } from './unkernel-source.mjs';

if (!existsSync(join(imageDir(), IMAGE)) && !await fetchReleased()) throw new Error(`no Linux image ${imageKey()} is built or released: run npm run image`);
const { resolvedUrls } = await servePage({ source: unkernelPage(), image: imageDir(), port: Number(process.env.PORT ?? 4173) });
console.log(`thebird: ${resolvedUrls.local[0]}`);

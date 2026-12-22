import { servePage } from '../desktop/page.mjs';
import { prepare } from './prepare.mjs';

const { resolvedUrls } = await servePage({ ...await prepare(), port: Number(process.env.PORT ?? 4173) });
console.log(`thebird: ${resolvedUrls.local[0]}`);

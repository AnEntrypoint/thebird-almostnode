import { join } from 'node:path';

export const engineResolve = (work) => ({
  name: 'thebird-engine-resolve',
  setup(build) {
    const fromReadableStream = (importer) => /[\\/]readable-stream[\\/]/.test(importer);
    build.onResolve({ filter: /^process\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-process.js') } : undefined));
    build.onResolve({ filter: /^buffer\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-buffer.js') } : undefined));
  },
});

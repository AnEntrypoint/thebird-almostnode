import { describe, test } from 'node:test';
import { chaos } from './support/drive-chaos.mjs';

const seeds = (process.env.THEBIRD_SEEDS ?? '1-6').split(',').flatMap((part) => {
  const [from, to = from] = part.split('-').map(Number);
  return Array.from({ length: to - from + 1 }, (_, at) => from + at);
});

describe('browsers and the Drive website change the same files at once, through a bad network, kills and refusals, end up equal and lose nothing', { concurrency: 3 }, () => {
  for (const seed of seeds) test(`seed ${seed}`, () => chaos(seed));
});

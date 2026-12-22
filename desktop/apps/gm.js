import { defineGroup } from 'unkernel-page/apps/types.ts';

export default defineGroup({ id: 'gm', title: 'gm', inline: true }, [{
  id: 'gm',
  title: 'gm',
  desc: 'An agent in the terminal that verifies its own work',
  icon: 'gm',
  colors: ['#334155', '#0f172a'],
  needs: { net: true },
  packages: { debian: [] },
  terminal: 'window',
  commands: ['cd /workspace && gm'],
}]);

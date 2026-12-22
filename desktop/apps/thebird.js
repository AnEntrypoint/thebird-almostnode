import { defineGroup } from 'unkernel-page/apps/types.ts';
import { hideDisplay } from 'unkernel-page/display.ts';
import { wm } from 'unkernel-page/wm.ts';
import { driveApp } from '../drive/app.js';
import '../open-app.js';
import { serviceApp } from '../service-app.js';

const freddie = serviceApp({ id: 'freddie', title: 'Freddie', desc: 'An agent that works in this machine', icon: 'F', colors: ['#7c3aed', '#312e81'], port: 7272, start: '/opt/thebird/freddie/serve', size: { w: 1100, h: 760 } });

const gm = {
  id: 'gm',
  title: 'gm',
  desc: 'An agent in the terminal that verifies its own work',
  icon: 'gm',
  colors: ['#334155', '#0f172a'],
  needs: { net: true },
  packages: { debian: [] },
  terminal: 'window',
  commands: ['cd /workspace && gm'],
};

const boxes = { id: 'sandboxes', title: 'Sandboxes', glyph: 'S', colors: ['#0f766e', '#134e4a'] };

const sandboxes = {
  kind: 'page',
  ...boxes,
  desc: 'Separate machines in this browser, each with its own files',
  icon: 'S',
  win: boxes.id,
  async open() {
    const { content } = await import('../sandboxes.js');
    hideDisplay();
    wm.open({ id: boxes.id, meta: boxes, dockId: `dock-${boxes.id}`, w: 520, h: 420, minW: 320, minH: 220, content });
  },
};

export default defineGroup({ id: 'thebird', title: 'thebird', inline: true }, [freddie, driveApp, gm, sandboxes]);

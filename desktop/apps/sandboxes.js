import { defineGroup } from 'unkernel-page/apps/types.ts';
import { hideDisplay } from 'unkernel-page/display.ts';
import { wm } from 'unkernel-page/wm.ts';

const meta = { id: 'sandboxes', title: 'Sandboxes', glyph: 'S', colors: ['#0f766e', '#134e4a'] };

export default defineGroup({ id: 'sandboxes', title: 'Sandboxes', inline: true }, [{
  kind: 'page',
  ...meta,
  desc: 'Separate machines in this browser, each with its own files',
  icon: 'S',
  win: meta.id,
  async open() {
    const { content } = await import('../sandboxes.js');
    hideDisplay();
    wm.open({ id: meta.id, meta, dockId: `dock-${meta.id}`, w: 520, h: 420, minW: 320, minH: 220, content });
  },
}]);

import { createCraftControl } from './craft-control.js';

const POLL_MS = 100;
const SHOWN_MS = 30000;

export const desktopOf = (page = globalThis) => {
  try {
    const host = page.parent;
    return host && host !== page && typeof host.webxfce?.craftWindow === 'function' ? host.webxfce : null;
  } catch {
    return null;
  }
};

export const surfaceOf = (host, app, { shownMs = SHOWN_MS } = {}) => {
  const handle = (open) => host.craftWindow(app, open);
  const frame = () => {
    const shown = handle(false)?.frame() ?? null;
    return shown?.getAttribute('src') ? shown : null;
  };
  return {
    frame,
    focus: () => handle(false)?.focus(),
    capture: (push) => handle(false)?.capture(push) ?? (() => {}),
    openFile: async (path) => handle(true).openFile(path),
    async open() {
      handle(true)?.focus();
      for (const until = Date.now() + shownMs; !frame(); ) {
        if (Date.now() >= until) throw new Error('the desktop window of ' + app + ' has not shown the app yet: call thebird_craft wait {app}');
        await new Promise((done) => setTimeout(done, POLL_MS));
      }
      return frame();
    },
  };
};

export const createCraftRouter = ({ panel, fsOp = null, desktop = desktopOf, create = createCraftControl }) => {
  const controls = new Map();
  const controlFor = (app) => {
    const host = desktop();
    if (!host || !app) return panel;
    if (!controls.has(app)) controls.set(app, create({ fsOp, surface: surfaceOf(host, app), show: () => host.craftWindow(app, false)?.focus() }));
    return controls.get(app);
  };
  return {
    mount: (app, url, options) => controlFor(app).mount(app, url, options),
    ready: (app, ms) => controlFor(app).ready(app, ms),
    commands: (input) => controlFor(input.app).commands(input),
    execute: (input) => controlFor(input.app).execute(input),
    inspect: (input) => controlFor(input.app).inspect(input),
    render: (input) => controlFor(input.app).render(input),
  };
};

export const PANEL_ROOT = '/workspace/panels';
export const PANEL_INTERVAL_MS = 2000;

const entriesOf = async (fsOp, path) => {
  const { entries, kinds } = await fsOp({ op: 'list', path });
  return entries.map((entry, at) => ({ name: entry.replace(/\/$/, ''), directory: kinds[at] === 'directory' }));
};

export const panelSnapshot = async (fsOp) => {
  const panels = {};
  if (!(await fsOp({ op: 'exists', path: PANEL_ROOT })).exists) return panels;
  for (const folder of (await entriesOf(fsOp, PANEL_ROOT)).filter((entry) => entry.directory)) {
    const dir = PANEL_ROOT + '/' + folder.name;
    const files = {};
    for (const file of (await entriesOf(fsOp, dir)).filter((entry) => !entry.directory)) {
      files[file.name] = (await fsOp({ op: 'read', path: dir + '/' + file.name })).text;
    }
    if (typeof files['index.html'] === 'string') panels[folder.name] = files;
  }
  return panels;
};

export const buildSrcdoc = (files) => files['index.html']
  .replace(/<link[^>]*\shref="([^"]+)"[^>]*>/g, (tag, href) => (typeof files[href] === 'string' ? '<style>' + files[href] + '</style>' : tag))
  .replace(/<script[^>]*\ssrc="([^"]+)"[^>]*><\/script>/g, (tag, src) => (typeof files[src] === 'string' ? '<script>' + files[src] + '</script>' : tag));

const fingerprint = (files) => JSON.stringify(Object.keys(files).sort().map((name) => [name, files[name]]));

export const startPanelHost = ({ doc = document, fsOp, intervalMs = PANEL_INTERVAL_MS } = {}) => {
  const host = doc.createElement('div');
  host.id = 'panels';
  doc.body.append(host);
  const mounted = new Map();

  const sync = async () => {
    const panels = await panelSnapshot(fsOp);
    for (const [name, entry] of mounted) {
      if (!panels[name]) {
        entry.section.remove();
        mounted.delete(name);
      }
    }
    for (const [name, files] of Object.entries(panels)) {
      let entry = mounted.get(name);
      if (!entry) {
        const section = doc.createElement('section');
        section.className = 'thebird-panel';
        section.dataset.panel = name;
        const title = doc.createElement('header');
        title.textContent = name;
        const frame = doc.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-scripts');
        frame.title = name;
        section.append(title, frame);
        host.append(section);
        entry = { section, frame, fingerprint: null };
        mounted.set(name, entry);
      }
      const next = fingerprint(files);
      if (next !== entry.fingerprint) {
        entry.fingerprint = next;
        entry.frame.srcdoc = buildSrcdoc(files);
        entry.section.dataset.version = String(Number(entry.section.dataset.version ?? 0) + 1);
      }
    }
    host.dataset.count = String(mounted.size);
  };

  const tick = () => sync().catch((error) => { host.dataset.error = String(error?.message ?? error).slice(0, 200); });
  tick();
  const timer = setInterval(tick, intervalMs);
  return { sync, stop: () => clearInterval(timer), names: () => [...mounted.keys()] };
};

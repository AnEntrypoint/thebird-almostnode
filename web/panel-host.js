export const PANEL_ROOT = '/workspace/panels';
export const PANEL_INTERVAL_MS = 2000;

const entriesOf = async (fsOp, path) => {
  const { entries, kinds } = await fsOp({ op: 'list', path });
  return entries.map((entry, at) => ({ name: entry.replace(/\/$/, ''), directory: kinds[at] === 'directory' }));
};

const HTML = /\.html?$/;

const readText = async (fsOp, path) => (await fsOp({ op: 'read', path })).text;

export const panelSnapshot = async (fsOp) => {
  const panels = {};
  if (!(await fsOp({ op: 'exists', path: PANEL_ROOT })).exists) return panels;
  for (const entry of await entriesOf(fsOp, PANEL_ROOT)) {
    const path = PANEL_ROOT + '/' + entry.name;
    if (!entry.directory) {
      if (HTML.test(entry.name)) panels[entry.name.replace(HTML, '')] = { 'index.html': await readText(fsOp, path) };
      continue;
    }
    const files = {};
    for (const file of (await entriesOf(fsOp, path)).filter((item) => !item.directory)) files[file.name] = await readText(fsOp, path + '/' + file.name);
    const pages = Object.keys(files).filter((name) => HTML.test(name));
    const main = typeof files['index.html'] === 'string' ? 'index.html' : pages.length === 1 ? pages[0] : null;
    if (main) panels[entry.name] = { ...files, 'index.html': files[main] };
  }
  return panels;
};

export const buildSrcdoc = (files) => files['index.html']
  .replace(/<link[^>]*\shref="([^"]+)"[^>]*>/g, (tag, href) => (typeof files[href] === 'string' ? '<style>' + files[href] + '</style>' : tag))
  .replace(/<script[^>]*\ssrc="([^"]+)"[^>]*><\/script>/g, (tag, src) => (typeof files[src] === 'string' ? '<script>' + files[src] + '</script>' : tag));

const fingerprint = (files) => JSON.stringify(Object.keys(files).sort().map((name) => [name, files[name]]));

const button = (doc, label, title, onClick) => {
  const element = doc.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.title = title;
  element.addEventListener('click', onClick);
  return element;
};

export const startPanelHost = ({ doc = document, fsOp, intervalMs = PANEL_INTERVAL_MS } = {}) => {
  const host = doc.createElement('div');
  host.id = 'panels';
  doc.body.append(host);
  const mounted = new Map();
  const dismissed = new Set();

  const create = (name) => {
    const section = doc.createElement('section');
    section.className = 'thebird-panel';
    section.dataset.panel = name;
    const title = doc.createElement('span');
    title.textContent = name;
    const frame = doc.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = name;
    const flip = (key) => () => (section.dataset[key] = String(section.dataset[key] !== 'true'));
    const header = doc.createElement('header');
    header.append(title, button(doc, '–', 'collapse', flip('collapsed')), button(doc, '⤢', 'enlarge', flip('expanded')), button(doc, '×', 'close until it changes', () => {
      dismissed.add(name);
      section.hidden = true;
    }));
    section.append(header, frame);
    host.append(section);
    return { section, frame, fingerprint: null };
  };

  const sync = async () => {
    const panels = await panelSnapshot(fsOp);
    for (const [name, entry] of mounted) {
      if (!panels[name]) {
        entry.section.remove();
        mounted.delete(name);
        dismissed.delete(name);
      }
    }
    for (const [name, files] of Object.entries(panels)) {
      const entry = mounted.get(name) ?? create(name);
      mounted.set(name, entry);
      const next = fingerprint(files);
      if (next === entry.fingerprint) continue;
      entry.fingerprint = next;
      entry.frame.srcdoc = buildSrcdoc(files);
      entry.section.dataset.version = String(Number(entry.section.dataset.version ?? 0) + 1);
      dismissed.delete(name);
      entry.section.hidden = false;
    }
    host.dataset.count = String(mounted.size);
  };

  doc.defaultView?.addEventListener('message', ({ source, data }) => {
    const height = Number(data?.thebirdPanel?.height);
    const entry = [...mounted.values()].find((item) => item.frame.contentWindow === source);
    if (entry && height > 0) entry.section.style.height = `${Math.min(Math.max(height + 34, 120), doc.defaultView.innerHeight * 0.6)}px`;
  });

  const tick = () => sync().catch((error) => { host.dataset.error = String(error?.message ?? error).slice(0, 200); });
  tick();
  const timer = setInterval(tick, intervalMs);
  return { sync, stop: () => clearInterval(timer), names: () => [...mounted.keys()] };
};

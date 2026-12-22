import { runEvents } from 'gm-lib';
import { desktop } from './desktop-bridge.js';
import { renderCraftPanel } from './craft-loader.js';
import { renderWindowsPanel } from './linux-windows.js';
import { withSandbox } from './sandbox.js';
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

const NO_SERVER = "Object.defineProperties(window,{WebSocket:{value:function(){throw new Error('WebSocket is unavailable in a panel: a panel has no server')}},EventSource:{value:function(){throw new Error('EventSource is unavailable in a panel: a panel has no server')}}})";
const GUARD = `<meta http-equiv="Content-Security-Policy" content="connect-src 'none'"><script>${NO_SERVER}</script>`;

export const isolatePanel = (html) => {
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (tag) => tag + GUARD);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (tag) => `${tag}<head>${GUARD}</head>`);
  if (/^\s*<!doctype[^>]*>/i.test(html)) return html.replace(/^\s*<!doctype[^>]*>/i, (tag) => tag + GUARD);
  return GUARD + html;
};

const panelDocument = (files) => isolatePanel(buildSrcdoc(files));

const fingerprint = (files) => JSON.stringify(Object.keys(files).sort().map((name) => [name, files[name]]));

const renderObservability = (doc) => {
  const root = doc.createElement('div');
  root.className = 'thebird-observability';
  root.style.cssText = 'height:100%;overflow:auto;padding:6px 8px;box-sizing:border-box;background:#0b1118;color:#c9d7db;font:12px Menlo,Consolas,monospace';
  const head = doc.createElement('div');
  head.style.cssText = 'color:#6fe1c6;margin-bottom:6px';
  const list = doc.createElement('div');
  root.append(head, list);
  const LINE = {
    request: (e) => `request ${e.model ?? ''}`,
    tool: (e) => `▶ ${e.name} ${e.detail}`,
    'tool-result': (e) => `${e.isError ? '✗' : '✓'} ${e.name} ${e.detail}`,
    file: (e) => `✎ ${e.path}`,
    wait: (e) => `⏳ ${e.seconds}s ${e.detail}`,
    fallback: (e) => `↪ ${e.from} → ${e.to}: ${e.detail}`,
    response: (e) => `HTTP ${e.status} ${e.model ?? ''}`,
    model: (e) => `model ${e.model}: ${e.detail}`,
    warning: (e) => `⚠ ${e.detail}`,
    turn: (e) => `turn done (${e.stopReason})`,
  };
  const draw = (view) => {
    head.textContent = `step: ${view.step}${view.budget ? ` · requests left ${view.budget.remaining ?? '?'}` : ''}`;
    list.replaceChildren(...view.entries.slice(-60).reverse().map((entry) => {
      const line = doc.createElement('div');
      line.textContent = (LINE[entry.kind]?.(entry) ?? entry.kind);
      return line;
    }));
  };
  draw(runEvents.snapshot());
  runEvents.subscribe(draw);
  return root;
};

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
  const builtins = new Set();
  const mountBuiltin = (name, render) => {
    builtins.add(name);
    mounted.set(name, create(name, render(doc)));
  };

  const create = (name, body = null) => {
    const section = doc.createElement('section');
    section.className = 'thebird-panel';
    section.dataset.panel = name;
    const title = doc.createElement('span');
    title.textContent = name;
    const frame = body ?? doc.createElement('iframe');
    if (!body) {
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.title = name;
    }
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
      if (!panels[name] && !builtins.has(name)) {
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
      entry.frame.srcdoc = panelDocument(files);
      entry.section.dataset.version = String(Number(entry.section.dataset.version ?? 0) + 1);
      dismissed.delete(name);
      entry.section.hidden = false;
    }
    host.dataset.count = String(mounted.size);
    const urlOf = (name) => withSandbox('?embed=panel:' + name, doc.baseURI);
    desktop.syncKind('panel', new Map([['panel:windows', { kind: 'panel', title: 'Linux windows', url: urlOf('windows') }], ...Object.entries(panels).map(([name, files]) => ['panel:' + name, { kind: 'panel', title: name, html: panelDocument(files), url: urlOf(name) }])]));
  };

  doc.defaultView?.addEventListener('message', ({ source, data }) => {
    const height = Number(data?.thebirdPanel?.height);
    const entry = [...mounted.values()].find((item) => item.frame.contentWindow === source);
    if (entry && height > 0) entry.section.style.height = `${Math.min(Math.max(height + 34, 120), doc.defaultView.innerHeight * 0.6)}px`;
  });

  const LAZY = { craft: (doc) => renderCraftPanel(doc), windows: renderWindowsPanel };
  const open = (name) => {
    if (!LAZY[name]) throw new Error('no built-in panel named ' + name);
    if (!mounted.has(name)) mountBuiltin(name, LAZY[name]);
    const { section } = mounted.get(name);
    dismissed.delete(name);
    section.hidden = false;
    return section;
  };

  mountBuiltin('observability', renderObservability);

  const tick = () => sync().catch((error) => { host.dataset.error = String(error?.message ?? error).slice(0, 200); });
  tick();
  const timer = setInterval(tick, intervalMs);
  return { sync, open, lazy: Object.keys(LAZY), stop: () => clearInterval(timer), names: () => [...mounted.keys()] };
};

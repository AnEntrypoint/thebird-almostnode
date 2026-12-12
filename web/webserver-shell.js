import sdk from '../sdk/browser/index.js';
import { endpoint } from './thebird-base.js';
import { desktop } from './desktop-bridge.js';
import { localServers, stopLocalServer, subscribeLocalServers } from './local-servers.js';

const phoneMedia = matchMedia('(max-width: 700px)');
const shell = document.getElementById('webserver-shell') ?? document.createElement('aside');
shell.id = 'webserver-shell';
shell.className = 'thebird-webserver-shell';
shell.dataset.shell = 'webservers';
shell.dataset.layout = phoneMedia.matches ? 'phone' : 'desktop';
shell.dataset.collapsed = 'true';
shell.dataset.open = 'false';
shell.dataset.hmr = 'connecting';
if (!shell.isConnected) document.body.append(shell);

const toggle = document.createElement('button');
toggle.id = 'webserver-shell-toggle';
toggle.type = 'button';
toggle.textContent = '≡';
toggle.setAttribute('aria-label', 'Show webservers');
document.body.append(toggle);

const applyLayout = () => {
  const phone = shell.dataset.layout === 'phone';
  const open = shell.dataset.open === 'true';
  const collapsed = shell.dataset.collapsed === 'true';
  const root = document.documentElement;
  root.dataset.webserverShell = phone ? 'phone' : collapsed ? 'collapsed' : 'expanded';
  root.dataset.webserverShellOpen = phone && open ? 'true' : 'false';
  root.style.setProperty('--webserver-shell-width', phone ? '0px' : collapsed ? '2.5rem' : '17rem');
};

const toggleShell = () => {
  if (shell.dataset.layout === 'phone') shell.dataset.open = shell.dataset.open === 'true' ? 'false' : 'true';
  else shell.dataset.collapsed = shell.dataset.collapsed === 'true' ? 'false' : 'true';
  applyLayout();
};

const el = (tag, attrs, ...children) => {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (name === 'text') node.textContent = value;
    else if (name === 'on') node.addEventListener(value[0], value[1]);
    else node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
};

const stopButton = (label, onClick) => el('button', { type: 'button', 'data-webserver-stop': '', title: label, on: ['click', onClick], text: 'Stop' });

const unregister = async (id) => {
  await fetch(endpoint('registry'), { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
};

const registeredCard = (server, refresh) => {
  const stop = () => {
    if (server.app?.port) stopLocalServer(server.app.port);
    return unregister(server.id).then(refresh);
  };
  return el('article', { class: 'webserver-card', 'data-webserver-id': server.id, 'data-webserver-status': server.status ?? 'static', 'data-webserver-hmr': server.hmr ?? 'off', 'data-app-state': server.app?.state ?? 'idle' },
    el('span', { 'aria-hidden': 'true', text: '◻' }),
    el('div', {},
      el('a', { href: `sites/${server.id}/` , text: server.title ?? server.id }),
      el('small', { text: `registered · ${location.origin}/sites/${server.id}/` }),
      el('small', { 'data-webserver-app-badge': '', text: server.app?.port ? `app on port ${server.app.port}` : 'static folder' }),
    ),
    el('div', {}, el('a', { 'data-webserver-settings': '', href: `sites/${server.id}/settings`, text: 'Settings' }), stopButton('unregister this webserver', stop)));
};

const localCard = ({ key, port }, refresh) => el('article', { class: 'webserver-card', 'data-local-port': String(port), 'data-webserver-status': 'running' },
  el('span', { 'aria-hidden': 'true', text: '◉' }),
  el('div', {},
    el('span', { text: `localhost:${port}` }),
    el('small', { text: `origin http://localhost:${port}` }),
    el('small', { 'data-webserver-app-badge': '', text: 'opened in this session' })),
  el('div', {}, stopButton(`stop port ${port}`, () => stopLocalServer(key, port).then(refresh))));

let registry = { servers: [] };
const announced = new Set();

const tellDesktop = (servers, local) => {
  desktop.syncKind('site', new Map(servers.map((server) => ['site:' + server.id, { kind: 'webserver', title: server.title ?? server.id, url: new URL('sites/' + server.id + '/', document.baseURI).href }])));
  desktop.syncKind('port', new Map(local.map(({ port }) => ['port:' + port, { kind: 'webserver', title: 'localhost:' + port, url: new URL('__thebird/port/' + port + '/', document.baseURI).href }])));
  for (const { port } of local) {
    if (announced.has(port)) continue;
    announced.add(port);
    desktop.notify({ title: 'server listening', body: 'localhost:' + port });
  }
};

const render = (next = registry) => {
  registry = next;
  const servers = registry.servers ?? [];
  const local = localServers();
  shell.dataset.count = String(servers.length + local.length);
  shell.dataset.hmr = 'live';
  const refresh = () => refresh_();
  const header = el('header', { class: 'webserver-shell-header' }, el('strong', { text: 'Webservers' }), el('button', { 'data-shell-toggle': '', 'aria-label': 'Show or hide webservers', on: ['click', toggleShell], text: '≡' }));
  const list = el('section', { 'data-webserver-list': '' },
    ...servers.map((server) => registeredCard(server, refresh)),
    ...local.map((entry) => localCard(entry, refresh)));
  const footer = el('footer', { 'data-webserver-prompts': '', text: 'Publish a folder with the thebird_register tool' });
  shell.replaceChildren(header, list, footer);
  tellDesktop(servers, local);
};

const refresh_ = async () => render(await sdk.registry());
const refresh = () => refresh_().catch((error) => {
  shell.dataset.hmr = 'failed';
  shell.dataset.error = String(error?.message ?? error).slice(0, 200);
});

applyLayout();
phoneMedia.addEventListener('change', (event) => {
  shell.dataset.layout = event.matches ? 'phone' : 'desktop';
  shell.dataset.open = 'false';
  applyLayout();
});
toggle.addEventListener('click', toggleShell);
subscribeLocalServers(() => render(registry));
sdk.events(async () => refresh());
refresh();
globalThis.THEBIRD_WEBSERVER_SHELL = { refresh, render, toggle: toggleShell };
export default { refresh, render, toggle: toggleShell };
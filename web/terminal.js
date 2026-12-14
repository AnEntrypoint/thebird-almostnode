const ISOLATION_RELOAD = 'thebird-isolation-reload';
const SETTLE_MS = 15000;

const settled = (work, ms) => Promise.race([work, new Promise((resolve) => setTimeout(resolve, ms))]);

const isolateThroughWorker = async () => {
  if (globalThis.crossOriginIsolated || !('serviceWorker' in navigator) || sessionStorage.getItem(ISOLATION_RELOAD)) return;
  await settled(navigator.serviceWorker.register('sw.js', { type: 'module', updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready), SETTLE_MS);
  if (!navigator.serviceWorker.controller) await settled(new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })), SETTLE_MS);
  if (!navigator.serviceWorker.controller) return;
  sessionStorage.setItem(ISOLATION_RELOAD, '1');
  location.reload();
  await new Promise(() => {});
};

await isolateThroughWorker();

import { Terminal } from './vendor/xterm/xterm.mjs';
import { FitAddon } from './vendor/xterm/addon-fit.mjs';
import { Unicode11Addon } from './vendor/xterm/addon-unicode11.mjs';
import { shellClient } from './shell-client.js';
import { createFreddieBridge } from './freddie-page.js';
import { link } from './rpc.js';
import { createPtyAdapter } from './pty-adapter.js';
import { assertNoHostRefusal, createGmHostTools, createPageAsk, feedGmTui, gmSettings, handleGmRequest, resizeGmTui, runGmTui, THEBIRD_GM_CAPABILITIES } from 'gm-lib/browser';
import './webserver-autostart.js';
import { attachEventHub, createGmHost, pageSystemPrompt, startEventHub } from './gm-host.js';
import { agentEvents, createWakeQueue, terminalRunReporter } from './agent-events.js';
import { thebirdGmTools } from './gm-host-tools.js';
import { localThebirdSnapshot, observeRuns, startThebirdState } from './thebird-state.js';
import './features.js';
import { applyFeatureRequest, loadFeatureRequests } from './features-bridge.js';
import './webserver-shell.js';
import './craft-workspace.js';
import { mountSettings, restoreGm } from './settings-panel.js';
import { startPanelHost } from './panel-host.js';
import { tileLayout } from './tile-layout.js';
import { craftLoader } from './craft-loader.js';
import { desktop } from './desktop-bridge.js';
import { installEmbeddedBirdman } from './birdman-frame.js';
import { rearmBirdmanEvents } from './birdman-browser.js';
import { controlSession, forgetSession, setSessionServers } from './local-servers.js';
import { withSandbox } from './shims/sandbox.js';
restoreGm();
mountSettings(document);

const params = new URLSearchParams(location.search);
const embed = params.get('embed');
if (embed) {
  globalThis.THEBIRD_EMBED = embed;
  document.documentElement.dataset.embed = embed.startsWith('panel:') ? 'panel' : 'term';
  if (embed.startsWith('panel:')) {
    const only = document.createElement('style');
    only.textContent = '#terminal, .term-box, .thebird-panel:not([data-panel="' + CSS.escape(embed.slice(6)) + '"]) { display: none !important }';
    document.head.append(only);
  }
}

const TABS_KEY = 'thebird.tabs';
const readJson = (text, fallback) => {
  try {
    return JSON.parse(text) ?? fallback;
  } catch {
    return fallback;
  }
};
const tabStateKey = (key) => 'thebird.tab.' + key;
const gmOf = (key) => readJson(sessionStorage.getItem(tabStateKey(key)), {}).gm ?? null;
const rememberGm = (key, gm) => sessionStorage.setItem(tabStateKey(key), JSON.stringify({ gm }));

const gmTerminals = {
  resume(sessionId, text) {
    const free = tabs.filter((tab) => !tab.closed && !tab.session.inGm());
    const rules = [(tab) => tab.session.queued(sessionId), (tab) => tab.session.lastGm() === sessionId, (tab) => tab === tabs[activeTab], () => true];
    const tab = rules.map((rule) => free.find(rule)).find(Boolean);
    return tab ? tab.session.resumeGm(sessionId, text) : null;
  },
};

const mountSession = ({ box, primary, key }) => {
  const term = new Terminal({
    cursorBlink: true,
    convertEol: true,
    fontFamily: 'Menlo, Consolas, "DejaVu Sans Mono", monospace',
    fontSize: 14,
    scrollback: 10000,
    allowProposedApi: true,
    theme: { background: '#000000', foreground: '#e5e5e5', cursor: '#e5e5e5' },
  });
  const screenText = () => {
    const buffer = term.buffer.active;
    const lines = [];
    for (let row = 0; row < buffer.length; row++) {
      const line = buffer.getLine(row);
      const text = line.translateToString(!buffer.getLine(row + 1)?.isWrapped);
      if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
      else lines.push(text);
    }
    return lines.join('\n').replace(/\n+$/, '');
  };
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new Unicode11Addon());
  term.unicode.activeVersion = '11';
  term.open(box);
  fit.fit();
  if (primary) document.body.dataset.renderer = 'dom';

  const observed = observeRuns(shellClient({ commandTimeoutMs: params.get('commandTimeoutMs') ?? undefined }), { onFinish: terminalRunReporter(agentEvents, key) });
  const client = observed.client;
  client.serve({
    servers: (ports) => setSessionServers(key, ports),
    files: (changes) => {
      for (const { type, path } of changes) agentEvents.emit('files', type, path);
    },
  });
  controlSession(key, { stop: (port) => client.stopServer(port) });
  const gmHost = createGmHost({
    client,
    ask: createPageAsk(),
    localState: () => localThebirdSnapshot({ term, current: observed.current }),
  });
  const eventHub = embed ? null : attachEventHub(gmHost, gmTerminals);
  const gmTools = createGmHostTools(gmHost, thebirdGmTools(gmHost));
  client.serve({
    request(payload) {
      if (payload.name === 'gm') return handleGmRequest(payload, gmHost, { signal: this.signal });
      throw new Error(`the page does not handle ${payload.name}`);
    },
  });
  if (primary) {
    globalThis.THEBIRD_GM_CAPABILITIES = THEBIRD_GM_CAPABILITIES;
    globalThis.THEBIRD_GM_SYSTEM_PROMPT = pageSystemPrompt();
    globalThis.THEBIRD_GM_TOOLS = gmTools;
    globalThis.THEBIRD_GM_HOST = gmHost;
    globalThis.THEBIRD_FREDDIE = createFreddieBridge(gmHost);
    globalThis.THEBIRD_EVENT_HUB = eventHub;
    globalThis.THEBIRD_WEBSERVERS = globalThis.THEBIRD_WEBSERVERS ?? null;
    globalThis.THEBIRD_CRAFT = globalThis.THEBIRD_CRAFT ?? null;
    document.body.dataset.gmTools = 'wired';
    document.body.dataset.gmPrompt = 'normal-computer';
    document.body.dataset.gmRefusals = assertNoHostRefusal(pageSystemPrompt()).length ? 'present' : 'none';
    navigator.serviceWorker?.addEventListener('message', ({ ports: [port] }) => port && link(port, { bridge: (request) => client.bridge(request) }));
    globalThis.thebird_startBackground = (port, files, entry) => client.background({ port, files, entry });
    client.serve({ feature: async (payload) => plainValue(await applyFeatureRequest(payload)) });
  }

  const pty = createPtyAdapter({
    term,
    client,
    onBusy: (busy) => {
      if (busy) document.body.dataset.busy = 'true';
      else delete document.body.dataset.busy;
    },
  });
  if (primary) {
    globalThis.thebird = { term, pty, text: screenText, features: globalThis.THEBIRD_FEATURES, applyFeatureRequest, loadFeatureRequests };
    startThebirdState({ term, current: observed.current });
    globalThis.THEBIRD_FEATURE_READY = loadFeatureRequests();
  }
  client.serve({ output: (text) => pty.writeOutput(text) });
  client.ready.then(() => {
    if (primary) document.body.dataset.engine = 'ready';
  }).catch(() => {
    if (primary) document.body.dataset.engine = 'failed';
  });

  let takingOver = false;
  let lastGm = null;
  const wakes = createWakeQueue((line) => pty.runLine(line));
  client.serve({ takeover: async ({ gm, resume, initial }) => {
    takingOver = true;
    if (primary) document.body.dataset.tui = 'gm';
    const queued = wakes.take(resume);
    let started = false;
    let code = 0;
    try {
      code = await runGmTui(term, {
        settings: gmSettings(gm),
        resume,
        initial: [initial, ...queued.texts].filter(Boolean).join('\n\n'),
        onSession: (id) => {
          rememberGm(key, id);
          if (!id) return;
          lastGm = id;
          started = true;
          queued.settle();
        },
      }, gmHost);
    } catch (error) {
      term.write('gm: ' + error.message + '\r\n');
      code = 1;
    }
    if (!started) queued.settle(new Error('the gm session did not open in terminal tab ' + key + '; its terminal shows why'));
    takingOver = false;
    if (primary) delete document.body.dataset.tui;
    return code;
  } });
  term.onData((data) => {
    if (!takingOver) pty.onData(data);
    else feedGmTui(data);
  });
  term.onResize(({ cols, rows }) => {
    pty.resize(cols);
    resizeGmTui(cols, rows);
  });
  new ResizeObserver(() => fit.fit()).observe(box);
  box.addEventListener('paste', (event) => {
    if (takingOver) return;
    event.preventDefault();
    event.stopPropagation();
    pty.paste(event.clipboardData?.getData('text/plain') ?? '');
  }, { capture: true });
  const touchScroll = { y: null, lines: 0 };
  box.addEventListener('touchstart', (event) => {
    touchScroll.y = event.touches[0].clientY;
  }, { passive: true });
  box.addEventListener('touchmove', (event) => {
    if (touchScroll.y === null) return;
    event.preventDefault();
    const y = event.touches[0].clientY;
    const lineHeight = box.clientHeight / term.rows;
    touchScroll.lines += (touchScroll.y - y) / lineHeight;
    const whole = Math.trunc(touchScroll.lines);
    if (whole) term.scrollLines(whole);
    touchScroll.lines -= whole;
    touchScroll.y = y;
  }, { passive: false });
  box.addEventListener('touchend', () => {
    touchScroll.y = null;
    touchScroll.lines = 0;
  });

  const engineBoot = (async () => {
    let engineReady = false;
    try {
      await client.ready;
      engineReady = true;
      if (primary && eventHub) {
        startEventHub(eventHub).catch((error) => pty.writeOutput('event hub: ' + error.message + '\n'));
        rearmBirdmanEvents(eventHub, { fsOp: gmHost.fsOp }).catch((error) => pty.writeOutput('birdman events: ' + error.message + '\n'));
      }
      await pty.refreshPrompt();
      if (primary) {
        document.body.dataset.shellMs = String(Math.round(performance.now()));
      }
    } catch (err) {
      pty.writeOutput('engine error: ' + err.message + '\n');
    }
    if (engineReady && primary) {
      for (const command of params.getAll('run')) pty.runLine(command);
    }
    if (engineReady && gmOf(key)) pty.runLine('gm --resume ' + gmOf(key));
    await pty.whenIdle();
  })();

  return { term, fit, box, client, pty, screenText, engineBoot, inGm: () => takingOver, lastGm: () => lastGm, queued: (sessionId) => wakes.has(sessionId), resumeGm: (sessionId, text) => wakes.add(sessionId, text), runLine: (line) => pty.runLine(line) };
};

const plainValue = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));

const primaryBox = document.getElementById('terminal');
const primarySession = mountSession({ box: primaryBox, primary: true, key: 'primary' });
const panelHost = startPanelHost({ doc: document, fsOp: (payload) => primarySession.client.fsOp(payload) });
for (const name of panelHost.lazy) tileLayout.provide('panel:' + name, () => panelHost.open(name));
craftLoader.onOpen(() => tileLayout.act({ action: 'show', id: 'panel:craft' }));

const featureBoot = (async () => {
  const requestCount = await globalThis.THEBIRD_FEATURE_READY.catch((error) => {
    document.body.dataset.featureError = String(error?.message ?? error).slice(0, 200);
    return 0;
  });
  document.body.dataset.features = String(requestCount);
})();

const tabBar = document.createElement('nav');
tabBar.id = 'tabs';
document.body.append(tabBar);
const control = (id, text, title) => {
  const element = document.createElement('button');
  element.type = 'button';
  element.id = id;
  element.textContent = text;
  element.title = title;
  return element;
};
const newTab = control('tab-new', '+', 'new terminal');
const newSessionButton = control('tab-new-session', 'New session', 'start a fresh gm session in this terminal');
const craftButton = control('craft-toggle', 'craft', 'show the craft apps panel');
craftButton.addEventListener('click', () => tileLayout.act({ action: 'show', id: 'panel:craft' }));
tabBar.append(newTab, newSessionButton, craftButton);

const tabs = [];
let activeTab = 0;

const saveTabs = () => sessionStorage.setItem(TABS_KEY, JSON.stringify({
  keys: tabs.filter((tab) => !tab.closed).map((tab) => tab.key),
  active: tabs[activeTab]?.key ?? null,
}));

const showTab = (index) => {
  activeTab = index;
  tabs.forEach((tab, position) => {
    if (tab.closed) return;
    tab.button.dataset.active = String(position === index);
    tab.box.hidden = position !== index;
  });
  const session = tabs[index]?.session;
  if (session) {
    session.fit.fit();
    session.term.focus();
  }
  saveTabs();
};

const attach = (session, box, key) => {
  const index = tabs.length;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tab';
  button.dataset.tab = String(index);
  button.textContent = 'terminal ' + (index + 1);
  const close = document.createElement('span');
  close.className = 'tab-close';
  close.textContent = '×';
  close.title = 'close terminal ' + (index + 1);
  button.append(close);
  button.addEventListener('click', (event) => {
    if (event.target === close) closeTab(index);
    else showTab(index);
  });
  box.dataset.tile = 'term:' + key;
  button.dataset.tileHandle = box.dataset.tile;
  tabBar.insertBefore(button, newTab);
  tabs.push({ key, session, box, button, closed: false });
  desktop.register('term:' + key, { kind: 'terminal', title: button.firstChild.textContent, url: withSandbox('?embed=term', document.baseURI) });
  return index;
};

const addTab = (key = 'tab-' + Math.random().toString(36).slice(2, 10)) => {
  const index = tabs.length;
  const box = document.createElement('div');
  box.className = 'term-box';
  box.id = 'terminal-' + (index + 1);
  document.body.insertBefore(box, document.getElementById('features'));
  attach(mountSession({ box, primary: false, key }), box, key);
  showTab(index);
  return index;
};

const closeTab = (index) => {
  const tab = tabs[index];
  if (!tab || tab.closed || tabs.filter((item) => !item.closed).length <= 1) return false;
  tab.closed = true;
  tab.session.client.close();
  forgetSession(tab.key);
  desktop.unregister('term:' + tab.key);
  tab.button.remove();
  tab.box.remove();
  sessionStorage.removeItem(tabStateKey(tab.key));
  if (activeTab === index) showTab(tabs.findIndex((item) => !item.closed));
  else saveTabs();
  return true;
};

newTab.addEventListener('click', () => addTab());
newSessionButton.addEventListener('click', () => {
  const tab = tabs[activeTab];
  rememberGm(tab.key, null);
  if (tab.session.inGm()) feedGmTui('/new\r');
  else tab.session.runLine('gm');
  tab.session.term.focus();
});

const saved = readJson(sessionStorage.getItem(TABS_KEY), null);
attach(primarySession, primaryBox, 'primary');
for (const key of (saved?.keys ?? []).filter((item) => item !== 'primary')) addTab(key);
if (saved && !saved.keys.includes('primary')) closeTab(0);
showTab(Math.max(0, tabs.findIndex((tab) => tab.key === saved?.active && !tab.closed)));

globalThis.thebirdTabs = {
  count: () => tabs.filter((tab) => !tab.closed).length,
  open: () => addTab(),
  activate: (index) => { if (tabs[index] && !tabs[index].closed) showTab(index); return activeTab; },
  close: (index) => closeTab(index),
  active: () => activeTab,
  text: (index) => (tabs[index] && !tabs[index].closed ? tabs[index].session.screenText() : null),
  ready: (index) => tabs[index]?.session.engineBoot.then(() => true, () => false) ?? Promise.resolve(false),
  newSession: () => newSessionButton.click(),
};

tileLayout.start();
const termTab = (id) => {
  const index = tabs.findIndex((tab) => !tab.closed && 'term:' + tab.key === id);
  if (index === -1) throw new Error('no open terminal ' + id);
  return index;
};
const DESKTOP_FS_OPS = new Set(['write', 'mkdir', 'remove', 'rename', 'copy', 'stat', 'readBase64', 'list']);
desktop.handle({
  fs: (request) => {
    if (!DESKTOP_FS_OPS.has(request.op)) throw new Error('the desktop may not ' + request.op);
    return primarySession.client.fsOp(request);
  },
  open: async (id) => {
    if (id.startsWith('term:')) showTab(termTab(id));
    else tileLayout.act({ action: 'show', id });
  },
  focus: async (id) => {
    if (id.startsWith('term:')) {
      showTab(termTab(id));
      return;
    }
    tileLayout.act({ action: 'show', id });
    try {
      tileLayout.act({ action: 'activate', id });
    } catch {
      return;
    }
  },
  close: async (id) => {
    if (!id.startsWith('term:')) {
      tileLayout.act({ action: 'hide', id });
      return;
    }
    if (!closeTab(termTab(id))) throw new Error('the last terminal stays open');
  },
});
desktop.listen();
installEmbeddedBirdman();
Promise.all([featureBoot, primarySession.engineBoot]).then(() => {
  document.body.dataset.boot = 'ready';
  document.body.dataset.done = 'true';
  primarySession.term.focus();
});
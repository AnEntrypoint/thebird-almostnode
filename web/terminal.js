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
import { attachEventHub, createGmHost, pageSystemPrompt, startEventHub } from './gm-host.js';
import { desktopCall, desktopOffered, useDesktop } from './freefall.js';
import { createFreefallSeat, seatedInDesktop } from './freefall-seat.js';
import { createFreefallBrain } from './freefall-brain.js';
import { agentEvents, createWakeQueue, terminalRunReporter } from './agent-events.js';
import { thebirdGmTools } from './gm-host-tools.js';
import { localThebirdSnapshot, observeRuns, startThebirdState } from './thebird-state.js';
import { mountSettings, onGmChange, restoreGm, workerSettings } from './settings-panel.js';
import { mountDrive } from './drive/panel.js';
import { startPanelHost } from './panel-host.js';
import { tileLayout } from './tile-layout.js';
import { craftLoader } from './craft-loader.js';
import { desktop } from './desktop-bridge.js';
import { installEmbeddedBirdman } from './birdman-frame.js';
import { rearmBirdmanEvents } from './birdman-browser.js';
import { controlSession, forgetSession, setSessionServers, stopLocalServer } from './local-servers.js';
import { withSandbox } from './shims/sandbox.js';
import { createFilesUi } from './page-files.js';
import { opencodeAhead, warmInBackground } from './idle-warm.js';
import { onGmStatus } from 'gm-lib';
import { guardUnload, work } from './page-work.js';
import { announceRun, askNoticesOnce, keepStorageOnce, mountCare } from './page-care.js';
import { shortcutFor, titled } from './shortcuts.js';
import { mountKeyRow } from './key-row.js';
import { mountProcessPanel } from './process-panel.js';
restoreGm();
const settingsPanel = mountSettings(document);
const filesUi = createFilesUi();
mountCare(document, settingsPanel);
mountDrive(document, { focusTerminal: () => [...document.querySelectorAll('.xterm-helper-textarea')].find((field) => field.offsetParent !== null)?.focus() });
guardUnload(globalThis);
work.onLongRun((run) => announceRun(run).catch((error) => console.warn('thebird: the notification was not shown:', error)));
onGmStatus((status) => work.set('gm', status.state === 'running', 'gm'));

const tabBar = document.createElement('nav');
tabBar.id = 'tabs';
document.body.append(tabBar);
const processPanel = mountProcessPanel(document, { tabBar });
const AGENT_COMMAND = /^\s*(?:gm|opencode)(?:\s|$)/;
const TERMINAL_TITLES = new Map();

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

const freefall = seatedInDesktop() ? createFreefallSeat({ brain: (events) => createFreefallBrain({ ...events, model: () => ({ ...globalThis.THEBIRD_GM }) }) }) : null;
if (freefall) {
  useDesktop(freefall);
  onGmChange(() => freefall.configure());
}
const offered = await desktopOffered();
const computer = offered ? desktopCall : undefined;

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

  const observed = observeRuns(shellClient({ commandTimeoutMs: params.get('commandTimeoutMs') ?? undefined, settings: workerSettings }), { onFinish: terminalRunReporter(agentEvents, key) });
  const client = observed.client;
  client.serve({
    servers: (ports) => setSessionServers(key, ports),
    processes: (list) => {
      work.set(`jobs:${key}`, list.some((entry) => entry.kind !== 'server'));
      processPanel.update(key, TERMINAL_TITLES.get(key) ?? 'terminal 1', list, (id) => client.stopProcess(id));
    },
    working: (source, on) => work.set(`${source}:${key}`, on, source === 'opencode' ? source : undefined),
    files: (changes) => {
      for (const { type, path } of changes) agentEvents.emit('files', type, path);
    },
  });
  controlSession(key, { stop: (port) => client.stopServer(port) });
  const gmHost = createGmHost({
    client,
    desktop: computer,
    offered,
    ask: createPageAsk(),
    localState: () => localThebirdSnapshot({ term, current: observed.current }),
  });
  const eventHub = embed ? null : attachEventHub(gmHost, gmTerminals);
  const hostTools = thebirdGmTools(gmHost);
  const gmTools = createGmHostTools(gmHost, hostTools);
  const shellTools = new Map(hostTools.filter((tool) => tool.name === 'thebird_craft' || tool.name === 'thebird_browser').map((tool) => [tool.name, tool]));
  client.serve({
    request(payload) {
      if (payload.name === 'gm') return handleGmRequest(payload, gmHost, { signal: this.signal });
      if (payload.name === 'tool' && shellTools.has(payload.tool)) return shellTools.get(payload.tool).execute(payload.input);
      if (payload.name === 'desktop') return payload.op === 'offered' ? desktopOffered() : desktopCall(payload.op, payload.args, { signal: this.signal });
      throw new Error(`the page does not handle ${payload.name}`);
    },
  });
  if (primary) {
    globalThis.THEBIRD_GM_CAPABILITIES = THEBIRD_GM_CAPABILITIES;
    globalThis.THEBIRD_GM_SYSTEM_PROMPT = pageSystemPrompt(offered);
    globalThis.THEBIRD_GM_TOOLS = gmTools;
    globalThis.THEBIRD_GM_HOST = gmHost;
    globalThis.THEBIRD_FREDDIE = createFreddieBridge(gmHost);
    globalThis.THEBIRD_EVENT_HUB = eventHub;
    document.body.dataset.gmTools = 'wired';
    document.body.dataset.gmPrompt = 'normal-computer';
    document.body.dataset.gmRefusals = assertNoHostRefusal(pageSystemPrompt(offered)).length ? 'present' : 'none';
    navigator.serviceWorker?.addEventListener('message', ({ ports: [port] }) => port && link(port, { bridge: (request) => client.bridge(request) }));
  }

  let busy = false;
  let raw = false;
  let takingOver = false;
  const trackCommand = () => work.set(`command:${key}`, busy && !raw && !takingOver);
  const pty = createPtyAdapter({
    term,
    client,
    onBusy: (on) => {
      busy = on;
      trackCommand();
      if (on) document.body.dataset.busy = 'true';
      else delete document.body.dataset.busy;
    },
  });
  if (primary) {
    globalThis.thebird = { term, pty, text: screenText };
    startThebirdState({ term, current: observed.current });
  }
  client.serve({ output: (text) => (raw ? pty.writeRaw(text) : pty.writeOutput(text)) });
  const files = filesUi.attach({ client, box, say: (text) => (takingOver || raw ? filesUi.toast(text) : pty.writeOutput(text)) });
  client.ready.then(() => {
    client.resize(term.cols, term.rows);
    if (primary) document.body.dataset.engine = 'ready';
  }).catch(() => {
    if (primary) document.body.dataset.engine = 'failed';
  });

  let lastGm = null;
  const wakes = createWakeQueue((line) => pty.runLine(line));
  client.serve({ takeover: async ({ gm, resume, initial }) => {
    takingOver = true;
    trackCommand();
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
    trackCommand();
    if (primary) delete document.body.dataset.tui;
    return code;
  } });
  let dragScrolls = false;
  client.serve({ raw: (on, scrolls = false) => {
    raw = on;
    dragScrolls = on && scrolls;
    if (on) pty.suspend();
    trackCommand();
  } });
  const noteCommand = () => {
    const { line } = pty.state();
    if (!line.trim()) return;
    keepStorageOnce();
    if (AGENT_COMMAND.test(line)) askNoticesOnce();
  };
  term.onData((typed) => {
    const data = keyRow ? keyRow.apply(typed) : typed;
    if (takingOver) feedGmTui(data);
    else if (raw) client.typed(data);
    else {
      if (data === '\r') noteCommand();
      pty.onData(data);
    }
  });
  term.onResize(({ cols, rows }) => {
    pty.resize(cols);
    resizeGmTui(cols, rows);
  });
  new ResizeObserver(() => fit.fit()).observe(box);
  box.addEventListener('paste', (event) => {
    if (takingOver || raw) return;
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
    if (whole && dragScrolls) client.typed((whole > 0 ? '\x1b[B' : '\x1b[A').repeat(Math.abs(whole)));
    else if (whole) term.scrollLines(whole);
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

  return { term, fit, box, client, files, pty, screenText, engineBoot, inGm: () => takingOver, lastGm: () => lastGm, queued: (sessionId) => wakes.has(sessionId), resumeGm: (sessionId, text) => wakes.add(sessionId, text), runLine: (line) => pty.runLine(line) };
};

const keyRow = embed?.startsWith('panel:') ? null : mountKeyRow(document, {
  send: (data) => tabs[activeTab]?.session.term.input(data),
  modes: () => tabs[activeTab].session.term.modes,
});

const primaryBox = document.getElementById('terminal');
const primarySession = mountSession({ box: primaryBox, primary: true, key: 'primary' });
const panelHost = startPanelHost({ doc: document, fsOp: (payload) => primarySession.client.fsOp(payload) });
for (const name of panelHost.lazy) tileLayout.provide('panel:' + name, () => panelHost.open(name));
craftLoader.onOpen(() => tileLayout.act({ action: 'show', id: 'panel:craft' }));

const control = (id, text, title) => {
  const element = document.createElement('button');
  element.type = 'button';
  element.id = id;
  element.textContent = text;
  element.title = title;
  return element;
};
const newTab = control('tab-new', '+', titled('new terminal', 'open'));
const newSessionButton = control('tab-new-session', 'New session', 'start a fresh gm session in this terminal');
const craftButton = control('craft-toggle', 'craft', 'show the craft apps panel');
craftButton.addEventListener('click', () => tileLayout.act({ action: 'show', id: 'panel:craft' }));
const panelsButton = control('panels-toggle', 'panels', 'show the panels full screen');
panelsButton.addEventListener('click', () => {
  const panel = document.querySelector('.thebird-panel');
  if (panel) tileLayout.act({ action: 'show', id: 'panel:' + panel.dataset.panel });
});
tabBar.prepend(newTab, newSessionButton, craftButton, panelsButton);
filesUi.mountControls({ tabBar, settings: settingsPanel, control, active: () => tabs[activeTab].session });
const driveToggle = document.getElementById('drive-toggle');
const narrowScreen = matchMedia('(max-width: 700px)');
const placeDriveToggle = () => (narrowScreen.matches ? tabBar : document.body).append(driveToggle);
narrowScreen.addEventListener('change', placeDriveToggle);
placeDriveToggle();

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
  close.title = titled('close terminal ' + (index + 1), 'close');
  button.append(close);
  button.addEventListener('click', (event) => {
    if (event.target === close) askCloseTab(index);
    else {
      showTab(index);
      tileLayout.reveal();
    }
  });
  TERMINAL_TITLES.set(key, 'terminal ' + (index + 1));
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
  document.body.append(box);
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
  work.drop(tab.key);
  processPanel.forget(tab.key);
  desktop.unregister('term:' + tab.key);
  tab.button.remove();
  tab.box.remove();
  sessionStorage.removeItem(tabStateKey(tab.key));
  if (activeTab === index) showTab(tabs.findIndex((item) => !item.closed));
  else saveTabs();
  return true;
};

const askCloseTab = (index) => {
  const tab = tabs[index];
  if (tab && work.busy(tab.key) && !globalThis.confirm('This terminal is still working. Close it anyway?')) return false;
  return closeTab(index);
};

const openTab = () => {
  addTab();
  tileLayout.reveal();
};

const stepTab = (from, step) => {
  const open = tabs.map((tab, index) => (tab.closed ? null : index)).filter((index) => index !== null);
  return open[(open.indexOf(from) + step + open.length) % open.length];
};

const SHORTCUT_ACTIONS = {
  open: openTab,
  close: () => askCloseTab(activeTab),
  previous: () => showTab(stepTab(activeTab, -1)),
  next: () => showTab(stepTab(activeTab, 1)),
  go: (at) => {
    const index = tabs.map((tab, position) => (tab.closed ? null : position)).filter((position) => position !== null)[at];
    if (index !== undefined) showTab(index);
  },
};
if (!embed) {
  globalThis.addEventListener('keydown', (event) => {
    const found = shortcutFor(event);
    if (!found) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) SHORTCUT_ACTIONS[found.action](found.at);
  }, { capture: true });
}

newTab.addEventListener('click', openTab);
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
    if (id.startsWith('port:')) {
      if (!(await stopLocalServer(Number(id.slice(5))))) throw new Error('nothing listens on ' + id);
      return;
    }
    if (!id.startsWith('term:')) {
      tileLayout.act({ action: 'hide', id });
      return;
    }
    if (!closeTab(termTab(id))) throw new Error('the last terminal stays open');
  },
});
desktop.listen();
installEmbeddedBirdman();
primarySession.engineBoot.then(() => {
  document.body.dataset.boot = 'ready';
  document.body.dataset.done = 'true';
  primarySession.term.focus();
  if (!embed) {
    warmInBackground([['opencode', opencodeAhead], ['python', () => primarySession.client.warmPython()]]).then((done) => {
      document.body.dataset.ahead = done.map(([name]) => name).join(' ');
    });
  }
});

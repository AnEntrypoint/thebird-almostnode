import { createBrowserHost, createEventHub, createGmSession, pageHostDefaults, pageSettings, systemPromptFor } from 'gm-lib/browser';
import { thebirdGmTools } from './gm-host-tools.js';
import { CAPABILITY_SHAPES } from './capability-shapes.js';
import { agentEvents, sourceDefinitions } from './agent-events.js';
import { desktop } from './desktop-bridge.js';
import { gmNote } from './shell-notes.js';

const PAGE_OPTIONS = { surface: 'all', auditor: true };
const TICK_LOCK = 'thebird-event-hub';
const environmentPrompt = (desktopOffered) => `${pageHostDefaults().environmentPrompt}\n\n${CAPABILITY_SHAPES}\n\n${gmNote(desktopOffered)}`;

export const pageSystemPrompt = (offered) => systemPromptFor({ ...pageHostDefaults(), ...PAGE_OPTIONS, environmentPrompt: environmentPrompt(offered) });

export const createGmHost = ({ client, ask, localState, desktop: computer, offered }) => createBrowserHost({
  client,
  ask,
  localState,
  ...(computer && { desktop: computer }),
  ...PAGE_OPTIONS,
  environmentPrompt: environmentPrompt(offered),
  extraTools: (host) => thebirdGmTools(host),
  bash: (command, { key } = {}) => client.tool(command, key),
  cancelBash: (key) => client.cancelTool(key),
  bashStart: (command) => client.toolStart(command),
  bashWait: (id) => client.toolWait(id),
  bashKill: (id) => client.toolKill(id),
  notify: (message) => desktop.notify({ title: 'gm', body: message }),
});

const runHeadless = async (request) => {
  const session = await request.open();
  try {
    if (request.kind === 'prompt') return await session.prompt(request.text);
    return await session.tools().find((tool) => tool.name === 'run_code').execute({ body: request.body }, {});
  } finally {
    session.close();
  }
};

export const createPageEventHub = (host, terminals) => {
  let headless = Promise.resolve();
  const hub = createEventHub({
    host,
    eventSources: sourceDefinitions(),
    openSession: ({ sessionId }) => createGmSession({ host, settings: pageSettings(), hub, resume: sessionId ?? 'latest', interactive: false }),
    wake: (request) => (request.kind === 'prompt' ? terminals.resume(request.session, request.text) : null) ?? (headless = headless.catch(() => {}).then(() => runHeadless(request))),
  });
  return hub;
};

let pageHub = null;

export const attachEventHub = (host, terminals) => {
  pageHub ??= createPageEventHub(host, terminals);
  host.eventHub = pageHub;
  agentEvents.bind(pageHub);
  return pageHub;
};

export const startEventHub = (hub, locks = globalThis.navigator?.locks) => {
  if (!locks) return hub.start();
  hub.queued?.();
  return locks.request(TICK_LOCK, async () => {
    await hub.start();
    await new Promise(() => {});
  });
};

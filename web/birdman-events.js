import { agentEvents } from './agent-events.js';

agentEvents.define('birdman', {
  about: 'A tab that the agent attached through Birdman (thebird_browser attach, or any action that reads or drives it) changed its title or address, finished loading, or was closed. Fires only while Birdman is active on this page.',
  extra: { targetId: ['string', 'the tab'], title: ['string', 'the tab title'], url: ['string', 'the tab address'] },
  types: {
    title: ['string', 'the new title'],
    url: ['string', 'the new address'],
    load: ['string', 'the address that finished loading'],
    closed: ['string', 'the targetId of the closed tab'],
  },
  example: { type: 'title', filter: { type: 'title', url: 'example.com' }, prompt: 'the tab title changed; read the tab and say what is different' },
});

const WATCHERS = new WeakMap();

const follow = (client, events) => {
  const tabs = new Map();
  const sessions = new Map();
  const navigated = new Map();
  const remember = ({ targetId, type, title, url }) => {
    if (type === 'page') tabs.set(targetId, { title, url });
  };
  const fire = (type, value, targetId, info = tabs.get(targetId)) => events.emit('birdman', type, value, { targetId, ...info });
  const HANDLERS = {
    'Target.attachedToTarget': ({ sessionId, targetInfo }) => {
      sessions.set(sessionId, targetInfo.targetId);
      remember(targetInfo);
    },
    'Target.targetInfoChanged': ({ targetInfo }) => {
      const before = tabs.get(targetInfo.targetId) ?? {};
      remember(targetInfo);
      if (targetInfo.type !== 'page') return;
      if (before.url !== targetInfo.url) fire('url', targetInfo.url, targetInfo.targetId);
      if (before.title !== targetInfo.title) fire('title', targetInfo.title, targetInfo.targetId);
    },
    'Page.frameNavigated': ({ frame }, sessionId) => {
      if (frame.parentId === undefined) navigated.set(sessionId, frame.url);
    },
    'Page.loadEventFired': (_, sessionId) => {
      const targetId = sessions.get(sessionId);
      if (targetId === undefined) return;
      const known = tabs.get(targetId) ?? {};
      const url = navigated.get(sessionId) ?? known.url ?? '';
      fire('load', url, targetId, known.url === url ? known : { url });
    },
    'Target.targetDestroyed': ({ targetId }) => {
      if (!tabs.has(targetId)) return;
      fire('closed', targetId, targetId);
      tabs.delete(targetId);
    },
  };
  const stop = client.onAny(({ method, params, sessionId }) => HANDLERS[method]?.(params, sessionId));
  client.targets().then((targets) => Promise.all(targets.map(async (target) => {
    if (!tabs.has(target.targetId)) remember(target);
    if (target.attached) sessions.set((await client.attach(target.targetId)).sessionId, target.targetId);
  }))).catch(() => {});
  return { stop, adopt: (sessionId, targetId) => sessions.set(sessionId, targetId) };
};

export const watchBirdman = (client, events = agentEvents) => {
  const current = WATCHERS.get(events);
  if (!events.bound || current?.client === client || current?.client.ready) return false;
  current?.stop();
  WATCHERS.set(events, { client, ...follow(client, events) });
  return true;
};

export const adoptBirdmanSession = (sessionId, targetId, events = agentEvents) => WATCHERS.get(events)?.adopt(sessionId, targetId);

export const createWork = ({ now = () => Date.now(), longMs = 30000 } = {}) => {
  const active = new Map();
  const listeners = new Set();
  return {
    set(key, on, agent) {
      const found = active.get(key);
      if (on) {
        if (!found) active.set(key, { agent, since: now() });
        return;
      }
      if (!found) return;
      active.delete(key);
      const ms = now() - found.since;
      if (found.agent && ms >= longMs) {
        for (const listener of listeners) listener({ agent: found.agent, ms });
      }
    },
    drop(owner) {
      for (const key of active.keys()) if (key.endsWith(`:${owner}`)) active.delete(key);
    },
    busy: (owner) => [...active.keys()].some((key) => owner === undefined || key.endsWith(`:${owner}`)),
    onLongRun(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

export const work = createWork();

export const followTurns = (ctx, owner, tracker = work) => {
  ctx?.on?.('session/event', (session, event) => {
    if (event.type === 'turn/start' || event.type === 'turn/end') tracker.set(`freddie-${session.id}:${owner}`, event.type === 'turn/start', 'Freddie');
  });
};

export const guardUnload = (target, tracker = work) => {
  target.addEventListener('beforeunload', (event) => {
    if (!tracker.busy()) return;
    event.preventDefault();
    event.returnValue = '';
  });
};

import { createGmSession } from './gm-agent.js';
import { gmSettings } from './gm-provider.js';

export { defineTool } from './common.js';
export { PROFILES } from './gm-subagent.js';

export const createGm = async ({ provider, host, ...options }) => {
  const session = await createGmSession({ host, settings: gmSettings(provider), interactive: false, ...options });
  return {
    session,
    run: (text) => session.prompt(text),
    stream: (text) => session.stream(text),
    steer: (text) => session.steer(text),
    abort: () => session.abort(),
    close: () => session.close(),
    get id() {
      return session.id;
    },
    get messages() {
      return session.engine.messages;
    },
  };
};

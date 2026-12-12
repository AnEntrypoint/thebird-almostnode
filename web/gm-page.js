import { runGmHeadless } from './gm-headless.js';
import { createGmSession } from './gm-agent.js';
import { gmSettings, modelLabel, resolveProvider } from './gm-provider.js';
import { createSessionStore } from './gm-session.js';

const done = (stdout, exitCode = 0, stderr = '') => ({ stdout, stderr, exitCode });

export const handleGmRequest = async (payload, host, { signal } = {}) => {
  const settings = gmSettings();
  try {
    if (payload.action === 'check') {
      const provider = resolveProvider(settings);
      const session = await createGmSession({ host, settings });
      const names = session.tools().map((tool) => tool.name);
      session.close();
      return done(`gm ready: ${modelLabel(provider)} (${provider.protocol}); key ${settings.apiKey ? 'set' : 'missing'}; tools ${names.join(', ')}\n`);
    }
    if (payload.action === 'sessions') {
      const records = await createSessionStore(host).list();
      return done(records.length ? records.map((record) => `${record.id}  ${record.turns} turns  ${record.title}`).join('\n') + '\n' : 'no saved sessions\n');
    }
    if (payload.action === 'prompt') {
      const result = await runGmHeadless({ host, prompt: payload.prompt, settings, resume: payload.resume ?? null, signal, trace: payload.trace === true });
      const trace = result.trace.length ? `${result.trace.join('\n')}\n\n` : '';
      return done(`${trace}${result.text}\n`);
    }
    return done('', 1, `gm: unknown request ${payload.action}`);
  } catch (error) {
    if (error?.cancelled || signal?.aborted) return done('', 130, 'cancelled');
    return done('', 1, `gm: ${error?.message ?? error}`);
  }
};

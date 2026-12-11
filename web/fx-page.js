import { runFxHeadless } from './fx-headless.js';
import { createFxSession } from './fx-agent.js';
import { fxSettings, modelLabel, resolveProvider } from './fx-provider.js';
import { createSessionStore } from './fx-session.js';

const done = (stdout, exitCode = 0, stderr = '') => ({ stdout, stderr, exitCode });

export const handleFxRequest = async (payload, host, { signal } = {}) => {
  const settings = fxSettings();
  try {
    if (payload.action === 'check') {
      const provider = resolveProvider(settings);
      const session = await createFxSession({ host, settings: { ...settings, apiKey: settings.apiKey || 'check' } });
      const names = session.tools().map((tool) => tool.name);
      session.close();
      return done(`fx ready: ${modelLabel(provider)} (${provider.protocol}); key ${settings.apiKey ? 'set' : 'missing'}; tools ${names.join(', ')}\n`);
    }
    if (payload.action === 'sessions') {
      const records = await createSessionStore(host).list();
      return done(records.length ? records.map((record) => `${record.id}  ${record.turns} turns  ${record.title}`).join('\n') + '\n' : 'no saved sessions\n');
    }
    if (payload.action === 'prompt') {
      const result = await runFxHeadless({ host, prompt: payload.prompt, settings, resume: payload.resume ?? null, signal, trace: payload.trace === true });
      const trace = result.trace.length ? `${result.trace.join('\n')}\n\n` : '';
      return done(`${trace}${result.text}\n`);
    }
    return done('', 1, `fx: unknown request ${payload.action}`);
  } catch (error) {
    if (error?.cancelled || signal?.aborted) return done('', 130, 'cancelled');
    return done('', 1, `fx: ${error?.message ?? error}`);
  }
};

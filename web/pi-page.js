import { runPiHeadless } from './pi-headless.js';
import { createPiSession } from './pi-agent.js';
import { modelLabel, piSettings, resolveModel } from './pi-model.js';
import { createSessionStore } from './pi-session.js';

const done = (stdout, exitCode = 0, stderr = '') => ({ stdout, stderr, exitCode });

export const handlePiRequest = async (payload, host, { signal } = {}) => {
  const settings = piSettings();
  try {
    if (payload.action === 'check') {
      const model = resolveModel(settings);
      return done(`pi ready: ${modelLabel(model)} (${model.api}); key ${settings.apiKey ? 'set' : 'missing'}; tools ${(await createPiSession({ host, settings: { ...settings, apiKey: settings.apiKey || 'check' } }).then((session) => {
        const names = session.agent.state.tools.map((tool) => tool.name);
        session.close();
        return names;
      })).join(', ')}\n`);
    }
    if (payload.action === 'sessions') {
      const records = await createSessionStore(host).list();
      return done(records.length ? records.map((record) => `${record.id}  ${record.turns} turns  ${record.title}`).join('\n') + '\n' : 'no saved sessions\n');
    }
    if (payload.action === 'prompt') {
      const result = await runPiHeadless({ host, prompt: payload.prompt, settings, resume: payload.resume ?? null, signal, trace: payload.trace === true });
      const trace = result.trace.length ? `${result.trace.join('\n')}\n\n` : '';
      return done(`${trace}${result.text}\n`);
    }
    return done('', 1, `pi: unknown request ${payload.action}`);
  } catch (error) {
    if (error?.cancelled || signal?.aborted) return done('', 130, 'cancelled');
    return done('', 1, `pi: ${error?.message ?? error}`);
  }
};

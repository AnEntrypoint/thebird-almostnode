import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { text } from 'node:stream/consumers';
import { promisify } from 'node:util';
import { count } from './words.js';

const { request } = process.getBuiltinModule('node:http');
const PORT = 7272;
const ANSWER_MS = 10_000;
const LABEL = 'AI';
const UNREADY = { ECONNREFUSED: 'Not started', STARTING: 'Freddie is starting' };

export const openFreddie = () => promisify(execFile)('open-app', ['freddie']);

const asker = (port) => async (method, payload = {}) => {
  const question = request({ host: '127.0.0.1', port, path: `/api/${method}`, method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(ANSWER_MS) });
  question.end(JSON.stringify({ type: 'client-request', rpcId: 'status', method, payload }));
  const [reply] = await once(question, 'response');
  if (reply.statusCode === 404) throw Object.assign(new Error('Freddie has no such call yet'), { code: 'STARTING' });
  const { result } = JSON.parse(await text(reply));
  if (!result.ok) throw new Error(`${method}: ${result.error.message}`);
  return result.value;
};

export const lookAtFreddie = async (port = PORT) => {
  const ask = asker(port);
  try {
    const [{ providers }, { namespaces }, { items }] = await Promise.all([ask('llm.providers'), ask('settings.describe'), ask('session.list')]);
    const keyOf = ({ settingsNs, settingsPath }) => settingsPath.reduce((at, name) => at?.[name], namespaces.find(({ ns }) => ns === settingsNs)?.value)?.apiKeyEnv;
    const active = providers.filter((provider) => provider.active);
    const { credentials } = await ask('credentials.describe', { refs: active.map(keyOf).filter(Boolean) });
    const ready = active.filter((provider) => !keyOf(provider) || credentials[keyOf(provider)]?.configured);
    if (!ready.length) return { label: LABEL, value: 'No model has a key yet', level: 'attention', action: { label: 'Add a key', do: 'freddie' } };
    const busy = items.filter(({ running }) => running).length;
    return { label: LABEL, value: `Ready: ${ready.map(({ displayName }) => displayName).join(', ')}${busy ? `. ${count(busy, 'agent')} at work` : ''}`, level: 'ok' };
  } catch (error) {
    return { label: LABEL, value: UNREADY[error.code] ?? 'Freddie does not answer', level: 'attention', action: { label: 'Open Freddie', do: 'freddie' } };
  }
};

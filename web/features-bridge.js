import { endpoint } from './thebird-base.js';
import { agentEvents } from './agent-events.js';
const API_URL = new URL('./features.json', import.meta.url).href;

const OPERATIONS = {
  register: (features, { id, spec, source }) => features.register(id, spec ?? {}, { source: source ?? 'page' }),
  update: (features, { id, patch }) => features.update(id, patch ?? {}),
  remove: (features, { id }) => features.remove(id),
  list: (features) => features.list(),
  clear: (features) => features.clear(),
};

const call = async (payload) => {
  const features = globalThis.THEBIRD_FEATURES;
  if (!features) {
    if (typeof globalThis.THEBIRD_FEATURE_TRANSPORT === 'function') return globalThis.THEBIRD_FEATURE_TRANSPORT(payload);
    throw new Error('THEBIRD_FEATURES is not mounted yet');
  }
  if (!Object.hasOwn(OPERATIONS, payload.op)) throw new Error(`unknown feature operation: ${payload.op}`);
  return OPERATIONS[payload.op](features, payload);
};

const FEATURE_EVENTS = new Set(['register', 'update', 'remove', 'clear']);

const manifest = {
  version: 1,
  api: 'THEBIRD_FEATURES',
  module: new URL('./features.js', import.meta.url).pathname,
  bridge: new URL('./features-bridge.js', import.meta.url).pathname,
  endpoints: [new URL('./features.json', import.meta.url).pathname, endpoint('registry'), endpoint('events'), endpoint('mcp')],
  operations: ['register', 'update', 'remove', 'list', 'clear', 'mcp', 'progress'],
  demo: 'gm-visible-demo',
};

export async function applyFeatureRequest(payload) {
  if (payload?.version && payload.version !== manifest.version) throw new Error(`feature API version ${payload.version} is not supported`);
  const result = await call(payload ?? {});
  if (FEATURE_EVENTS.has(payload?.op)) agentEvents.emit('features', payload.op, payload.id ?? '');
  return result;
}

export async function loadFeatureRequests(url = API_URL) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`feature manifest returned ${response.status}`);
  const document = await response.json();
  const requests = Array.isArray(document) ? document : document.requests ?? [];
  for (const request of requests) await applyFeatureRequest(request);
  return requests.length;
}

globalThis.THEBIRD_FEATURE_BRIDGE = { manifest, applyFeatureRequest, loadFeatureRequests };
export default { manifest, applyFeatureRequest, loadFeatureRequests };
export { manifest };

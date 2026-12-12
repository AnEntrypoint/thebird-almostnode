import { serverReady } from '../../web/thebird-base.js';

const at = (path) => new URL(path, document.baseURI).href;
const ask = async (path, body) => {
  await serverReady();
  const init = body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  return (await fetch(at(path), init)).json();
};
const api = {
  registry: () => ask('__thebird/registry'),
  settings: (id) => ask(`sites/${id}/settings`),
  saveSettings: (id, values) => ask(`sites/${id}/settings`, values),
  mcp: (id, method, params = {}) => ask(`__thebird/mcp/${id}`, { method, params }),
  progress: (payload) => ask('__thebird/progress', payload),
  events(handler) { serverReady().then(() => { const source = new EventSource(at('__thebird/events')); for (const name of ['webservers', 'registered', 'unregistered']) source.addEventListener(name, (event) => handler(JSON.parse(event.data))); }, () => {}); },
  feature(payload) { return globalThis.THEBIRD_FEATURES?.applyFeatureRequest?.(payload) ?? globalThis.thebird?.applyFeatureRequest?.(payload); },
};
globalThis.THEBIRD_WEBSERVERS = api;
export default api;
export { api };

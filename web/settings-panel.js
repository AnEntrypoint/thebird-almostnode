import { deviceButtons } from './linux-devices.js';
import { linuxSettings, saveLinuxSettings } from './linux-settings.js';

const STORE = 'thebird.gm';
const FIELDS = [
  { name: 'apiKey', label: 'API key', type: 'password' },
  { name: 'model', label: 'Model', type: 'text' },
  { name: 'provider', label: 'Provider name (optional label)', type: 'text' },
  { name: 'baseUrl', label: 'Base URL (required, OpenAI-compatible, e.g. https://api.example.com/v1)', type: 'url' },
  { name: 'fallbackModels', label: 'Fallback models (comma separated, optional)', type: 'text' },
];

const LINUX_FIELDS = [
  { name: 'wisp', label: 'Network relay for Linux (Wisp server, wss://…, optional)', type: 'url' },
  { name: 'tailnet', label: 'Tailscale name of this machine (optional; Linux joins your tailnet)', type: 'text' },
  { name: 'exitNode', label: 'Tailscale exit node (optional; carries all traffic of Linux)', type: 'text' },
  { name: 'memory', label: 'Memory of Linux in MiB (optional)', type: 'number' },
  { name: 'cpus', label: 'Processors of Linux (optional)', type: 'number' },
];

const URL_LIKE = /^https?:\/\//i;

const changes = new EventTarget();

export const onGmChange = (listener) => {
  const handler = () => listener(globalThis.THEBIRD_GM ?? {});
  changes.addEventListener('change', handler);
  return () => changes.removeEventListener('change', handler);
};

const normalize = ({ gatewayChatUrl, ...rest }) => {
  const baseUrl = [rest.baseUrl, gatewayChatUrl, rest.provider].find((value) => typeof value === 'string' && URL_LIKE.test(value));
  if (!baseUrl) return rest;
  const { provider, ...others } = rest;
  return { ...others, ...(typeof provider === 'string' && !URL_LIKE.test(provider) ? { provider } : {}), baseUrl };
};

const readStored = () => {
  try {
    const value = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    if (!value || typeof value !== 'object') return {};
    return normalize(value);
  } catch {
    return {};
  }
};

const liveGm = () => ({ ...readStored(), ...(globalThis.THEBIRD_GM && typeof globalThis.THEBIRD_GM === 'object' ? globalThis.THEBIRD_GM : {}) });

export const maskKey = (key) => (typeof key === 'string' && key ? '\u2022'.repeat(Math.max(0, key.length - 4)) + key.slice(-4) : 'not set');

export const applyGm = (patch) => {
  const current = globalThis.THEBIRD_GM && typeof globalThis.THEBIRD_GM === 'object' ? normalize(globalThis.THEBIRD_GM) : {};
  const stored = normalize({ ...readStored(), ...patch });
  for (const field of FIELDS) if (!stored[field.name]) delete stored[field.name];
  localStorage.setItem(STORE, JSON.stringify(stored));
  const next = Object.fromEntries(FIELDS.map((field) => [
    field.name,
    field.name in patch ? String(stored[field.name] ?? '') : (stored[field.name] ?? current[field.name] ?? ''),
  ]));
  globalThis.THEBIRD_GM = { ...current, ...next };
  if (FIELDS.some((field) => (current[field.name] ?? '') !== (globalThis.THEBIRD_GM[field.name] ?? ''))) changes.dispatchEvent(new Event('change'));
  return globalThis.THEBIRD_GM;
};

export const restoreGm = () => {
  const current = globalThis.THEBIRD_GM && typeof globalThis.THEBIRD_GM === 'object' ? normalize(globalThis.THEBIRD_GM) : {};
  globalThis.THEBIRD_GM = { apiKey: '', model: '', provider: '', baseUrl: '', ...current };
  return applyGm({});
};

const STYLE = `
#settings-toggle { position: fixed; right: 8px; z-index: 20; font: 12px monospace; background: #1b1b1b; color: #ddd; border: 1px solid #444; padding: 3px 8px; cursor: pointer; }
#settings-toggle { bottom: 40px; }
#settings-panel fieldset { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 6px; border: 1px solid #444; }
#settings-panel { position: fixed; bottom: 72px; right: 8px; z-index: 20; display: grid; gap: 6px; max-height: calc(100vh - 90px); overflow: auto; padding: 10px; background: #111; color: #ddd; border: 1px solid #444; font: 12px monospace; width: 320px; }
#settings-panel[hidden] { display: none }
#settings-panel label { display: grid; gap: 2px; }
#settings-panel input { font: inherit; background: #000; color: #eee; border: 1px solid #555; padding: 3px; }
#settings-panel [data-role="status"] { color: #9c9; min-height: 1em; }
`;

const focusActiveTerminal = (doc) => {
  const fields = [...doc.querySelectorAll('.xterm-helper-textarea')];
  (fields.find((field) => field.offsetParent !== null) ?? fields[0])?.focus();
};

export const mountSettings = (doc = document, { focusTerminal = () => focusActiveTerminal(doc) } = {}) => {
  const style = doc.createElement('style');
  style.textContent = STYLE;
  doc.head.append(style);

  const toggle = doc.createElement('button');
  toggle.id = 'settings-toggle';
  toggle.type = 'button';
  toggle.textContent = 'Settings';

  const panel = doc.createElement('form');
  panel.id = 'settings-panel';
  panel.autocomplete = 'off';
  panel.hidden = true;
  const inputs = {};
  for (const field of [...FIELDS, ...LINUX_FIELDS]) {
    const label = doc.createElement('label');
    label.textContent = field.label;
    const input = doc.createElement('input');
    input.name = field.name;
    input.type = field.type;
    input.dataset.setting = field.name;
    input.autocomplete = 'off';
    label.append(input);
    panel.append(label);
    inputs[field.name] = input;
  }
  const status = doc.createElement('div');
  status.dataset.role = 'status';
  const sync = () => {
    const current = liveGm();
    for (const field of FIELDS) inputs[field.name].value = typeof current[field.name] === 'string' ? current[field.name] : '';
    const linux = linuxSettings();
    for (const field of LINUX_FIELDS) inputs[field.name].value = linux[field.name] ?? '';
    status.textContent = `API key: ${maskKey(current.apiKey)}`;
  };
  sync();
  const save = doc.createElement('button');
  save.type = 'submit';
  save.textContent = 'Save';
  const cancel = doc.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Close';
  panel.append(deviceButtons(doc, (text) => (status.textContent = text)), status, save, cancel);

  const open = () => {
    panel.hidden = false;
    sync();
  };
  const close = () => {
    if (panel.hidden) return;
    panel.hidden = true;
    focusTerminal();
  };
  toggle.addEventListener('click', () => (panel.hidden ? open() : close()));
  cancel.addEventListener('click', close);
  doc.addEventListener('keydown', (event) => {
    if ((event.key === 'Escape' || event.key === 'Esc') && !panel.hidden) close();
  }, true);
  doc.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && !panel.contains(event.target) && event.target !== toggle) close();
  });
  panel.addEventListener('submit', (event) => {
    event.preventDefault();
    const next = applyGm({ apiKey: inputs.apiKey.value.trim(), model: inputs.model.value.trim(), provider: inputs.provider.value.trim(), baseUrl: inputs.baseUrl.value.trim(), fallbackModels: inputs.fallbackModels.value.trim() });
    saveLinuxSettings(Object.fromEntries(LINUX_FIELDS.map(({ name }) => [name, inputs[name].value.trim()])));
    status.textContent = `Saved. API key: ${maskKey(next.apiKey)}. The next gm call uses it; Linux settings apply after a reload.`;
    close();
  });

  doc.body.append(toggle, panel);
  globalThis.THEBIRD_SETTINGS = {
    get: () => ({ apiKey: maskKey(globalThis.THEBIRD_GM?.apiKey), model: globalThis.THEBIRD_GM?.model ?? null, provider: globalThis.THEBIRD_GM?.provider ?? null, baseUrl: globalThis.THEBIRD_GM?.baseUrl ?? null, fallbackModels: globalThis.THEBIRD_GM?.fallbackModels ?? null }),
    save: (patch) => applyGm(patch),
    subscribe: onGmChange,
  };
  return { panel, status };
};

import { CHAT_PROTOCOL, CUSTOM, PROTOCOLS, PROVIDERS, envNameOf, opencodeConfigOf, originOf, providerOf, shellEnvOf } from './providers.js';
import { beginSignIn, finishSignIn } from './openrouter-auth.js';

const STORE = 'thebird.gm';
const FIELDS = [
  { name: 'apiKey', label: 'API key', type: 'password' },
  { name: 'model', label: 'Model', type: 'text' },
  { name: 'provider', label: 'Provider name (optional label)', type: 'text' },
  { name: 'baseUrl', label: 'Base URL (https, or http on this computer)', type: 'url' },
  { name: 'protocol', label: 'Protocol', options: PROTOCOLS },
  { name: 'fallbackModels', label: 'Fallback models (comma separated, optional)', type: 'text' },
  { name: 'githubToken', label: 'GitHub token (optional, becomes GITHUB_TOKEN)', type: 'password' },
];
const OPTIONAL = ['protocol', 'githubToken'];
const CUSTOM_FIELDS = ['baseUrl', 'provider', 'protocol', 'model', 'fallbackModels'];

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

const remember = (saved, { baseUrl, apiKey, model }) => {
  const origin = originOf(baseUrl);
  if (!origin) return saved;
  const { [origin]: held, ...rest } = saved;
  return apiKey ? { ...rest, [origin]: { apiKey, ...(model && { model }) } } : rest;
};

const switching = (patch, previous, current) => {
  const from = previous.baseUrl ?? current.baseUrl;
  if (!('baseUrl' in patch) || originOf(patch.baseUrl) === originOf(from)) return { ...patch };
  const held = (previous.saved ?? {})[originOf(patch.baseUrl)];
  const foreign = originOf(patch.baseUrl) && originOf(from) && (providerOf(from) || providerOf(patch.baseUrl));
  return {
    protocol: providerOf(patch.baseUrl)?.protocol ?? '',
    ...(!('apiKey' in patch) && held && { apiKey: held.apiKey, ...(held.model && { model: held.model }) }),
    ...(!('apiKey' in patch) && !held && foreign && { apiKey: '' }),
    ...patch,
  };
};

export const applyGm = (patch) => {
  const current = globalThis.THEBIRD_GM && typeof globalThis.THEBIRD_GM === 'object' ? normalize(globalThis.THEBIRD_GM) : {};
  const previous = readStored();
  const held = previous.apiKey ? remember(previous.saved ?? {}, previous) : previous.saved ?? {};
  const changed = switching(patch, { ...previous, saved: held }, current);
  const stored = normalize({ ...previous, ...changed });
  stored.saved = 'apiKey' in changed || 'model' in changed ? remember(held, stored) : held;
  if (originOf(stored.baseUrl) && !providerOf(stored.baseUrl)) stored.custom = Object.fromEntries(CUSTOM_FIELDS.map((name) => [name, stored[name] ?? '']));
  for (const field of FIELDS) if (!stored[field.name]) delete stored[field.name];
  localStorage.setItem(STORE, JSON.stringify(stored));
  const next = Object.fromEntries(FIELDS.map((field) => [
    field.name,
    field.name in changed ? String(stored[field.name] ?? '') : (stored[field.name] ?? current[field.name] ?? ''),
  ]));
  const value = { ...current, ...next };
  for (const name of OPTIONAL) if (!value[name]) delete value[name];
  globalThis.THEBIRD_GM = value;
  if (FIELDS.some((field) => (current[field.name] ?? '') !== (value[field.name] ?? ''))) changes.dispatchEvent(new Event('change'));
  return globalThis.THEBIRD_GM;
};

const adoptStored = () => {
  const stored = readStored();
  const value = { ...globalThis.THEBIRD_GM };
  for (const { name } of FIELDS) value[name] = stored[name] ?? '';
  for (const name of OPTIONAL) if (!value[name]) delete value[name];
  globalThis.THEBIRD_GM = value;
  changes.dispatchEvent(new Event('change'));
};

export const workerSettings = () => {
  const gm = liveGm();
  return { env: shellEnvOf(gm, readStored().saved), opencode: opencodeConfigOf(gm) };
};

const idOf = (baseUrl) => (baseUrl ? providerOf(baseUrl)?.id ?? CUSTOM : '');

export const providerFields = (id) => {
  const current = liveGm();
  if (idOf(current.baseUrl) === id) return Object.fromEntries(FIELDS.map(({ name }) => [name, current[name] ?? '']));
  const { saved = {}, custom = {} } = readStored();
  const provider = PROVIDERS.find((each) => each.id === id);
  const base = provider ? { ...provider, provider: provider.name } : id === CUSTOM ? custom : {};
  const held = saved[originOf(base.baseUrl)];
  const offered = Object.fromEntries(FIELDS.map(({ name }) => [name, base[name] ?? '']));
  return { ...offered, apiKey: held?.apiKey ?? '', model: held?.model ?? base.model ?? '', githubToken: current.githubToken ?? '' };
};

export const providerPresets = () => PROVIDERS.map(({ id, name }) => {
  const { baseUrl, model } = providerFields(id);
  return { id, name, baseUrl, model };
});

const describeKey = (gm) => `API key: ${maskKey(gm.apiKey)}${gm.apiKey && originOf(gm.baseUrl) ? `, $${envNameOf(gm)} in the shell` : ''}`;

export const restoreGm = () => {
  const current = globalThis.THEBIRD_GM && typeof globalThis.THEBIRD_GM === 'object' ? normalize(globalThis.THEBIRD_GM) : {};
  globalThis.THEBIRD_GM = { apiKey: '', model: '', provider: '', baseUrl: '', ...current };
  return applyGm({});
};

const STYLE = `
#settings-toggle { position: fixed; right: 8px; z-index: 20; font: 12px monospace; background: #1b1b1b; color: #ddd; border: 1px solid #444; padding: 3px 8px; cursor: pointer; }
#settings-toggle { bottom: 40px; }
#settings-panel { position: fixed; bottom: 72px; right: 8px; z-index: 20; display: grid; gap: 6px; padding: 10px; background: #111; color: #ddd; border: 1px solid #444; font: 12px monospace; width: 320px; max-width: calc(100vw - 16px); max-height: calc(100vh - 88px); overflow-y: auto; box-sizing: border-box; }
#settings-panel[hidden], #settings-panel [hidden] { display: none }
#settings-panel label { display: grid; gap: 2px; }
#settings-panel input, #settings-panel select { font: inherit; background: #000; color: #eee; border: 1px solid #555; padding: 3px; }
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
  const add = (name, text, control) => {
    const label = doc.createElement('label');
    label.textContent = text;
    control.name = name;
    control.dataset.setting = name;
    control.autocomplete = 'off';
    label.append(control);
    panel.append(label);
    inputs[name] = control;
  };
  const select = (choices) => {
    const control = doc.createElement('select');
    control.append(...choices.map(([value, text]) => new doc.defaultView.Option(text, value)));
    return control;
  };
  add('preset', 'Provider', select([['', 'Choose a provider'], ...PROVIDERS.map(({ id, name }) => [id, name]), [CUSTOM, 'Custom (your own server)']]));
  const signIn = doc.createElement('button');
  signIn.type = 'button';
  signIn.dataset.setting = 'signIn';
  signIn.textContent = 'Sign in with OpenRouter';
  panel.append(signIn);
  for (const field of FIELDS) {
    if (field.options) add(field.name, field.label, select(field.options.map((option) => [option, option])));
    else add(field.name, field.label, Object.assign(doc.createElement('input'), { type: field.type }));
  }
  const status = doc.createElement('div');
  status.dataset.role = 'status';
  const arrange = () => {
    inputs.protocol.parentElement.hidden = inputs.preset.value !== CUSTOM;
  };
  const fill = (values) => {
    for (const field of FIELDS) inputs[field.name].value = typeof values[field.name] === 'string' ? values[field.name] : '';
    inputs.protocol.value ||= CHAT_PROTOCOL;
  };
  const sync = () => {
    const current = liveGm();
    fill(current);
    inputs.preset.value = idOf(current.baseUrl);
    arrange();
    status.textContent = describeKey(current);
  };
  sync();
  inputs.preset.addEventListener('change', () => {
    fill({ ...providerFields(inputs.preset.value), githubToken: inputs.githubToken.value });
    arrange();
  });
  inputs.baseUrl.addEventListener('input', () => {
    inputs.preset.value = idOf(inputs.baseUrl.value.trim());
    arrange();
  });
  const save = doc.createElement('button');
  save.type = 'submit';
  save.textContent = 'Save';
  const cancel = doc.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Close';
  panel.append(status, save, cancel);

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
    const values = Object.fromEntries(FIELDS.map((field) => [field.name, inputs[field.name].value.trim()]));
    const known = providerOf(values.baseUrl);
    const protocol = known ? known.protocol ?? '' : values.protocol === CHAT_PROTOCOL ? '' : values.protocol;
    const next = applyGm({ ...values, protocol, model: values.model || known?.model || '' });
    status.textContent = `Saved. ${describeKey(next)}. The next gm, Freddie or opencode call uses it.`;
    close();
  });

  const view = doc.defaultView;
  view?.addEventListener?.('storage', (event) => {
    if (event.key !== STORE) return;
    adoptStored();
    if (!panel.hidden) sync();
  });
  const report = (text) => {
    open();
    status.textContent = text;
  };
  signIn.addEventListener('click', () => {
    beginSignIn(view).then(() => report('Finish signing in in the new tab; this one follows.'), (error) => report(error.message));
  });
  if (view?.location) {
    finishSignIn(view).then((key) => {
      if (!key) return;
      const fields = providerFields('openrouter');
      const next = applyGm({ ...fields, apiKey: key, model: fields.model || PROVIDERS.find((each) => each.id === 'openrouter').model });
      report(`Signed in with OpenRouter. ${describeKey(next)}.`);
    }).catch((error) => report(error.message));
  }

  doc.body.append(toggle, panel);
  globalThis.THEBIRD_SETTINGS = {
    get: () => ({ apiKey: maskKey(globalThis.THEBIRD_GM?.apiKey), model: globalThis.THEBIRD_GM?.model ?? null, provider: globalThis.THEBIRD_GM?.provider ?? null, baseUrl: globalThis.THEBIRD_GM?.baseUrl ?? null, protocol: globalThis.THEBIRD_GM?.protocol ?? null, fallbackModels: globalThis.THEBIRD_GM?.fallbackModels ?? null, githubToken: maskKey(globalThis.THEBIRD_GM?.githubToken) }),
    save: (patch) => applyGm(patch),
    subscribe: onGmChange,
    providers: providerPresets,
  };
  return { panel, status };
};

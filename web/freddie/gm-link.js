export const GM_ROUTE = 'gm';
export const CREDENTIAL_REF = 'THEBIRD_GM_API_KEY';

const text = (value) => (typeof value === 'string' ? value : '');

const fallbacksOf = (gm) => text(gm.fallbackModels).split(',').map((id) => id.trim()).filter(Boolean);

const idsOf = (gm) => [...new Set([text(gm.model).trim(), ...fallbacksOf(gm)].filter(Boolean))];

const omit = (section, keys) => Object.fromEntries(Object.entries(section).filter(([key]) => !keys.includes(key)));

const described = (models) => models.filter((entry) => Object.keys(entry).some((key) => key !== 'id'));

const catalog = (gm, stored) => {
  const held = new Map((Array.isArray(stored.models) ? stored.models : []).map((entry) => [entry.id, entry]));
  return idsOf(gm).map((id) => ({ ...held.get(id), id }));
};

const promote = (gm, model) => {
  const current = text(gm.model).trim();
  if (model === '' || model === current) return {};
  const rest = fallbacksOf(gm);
  return { model, ...rest.includes(model) ? { fallbackModels: rest.map((id) => (id === model ? current : id)).filter(Boolean).join(', ') } : {} };
};

export const GM_LINKS = {
  'llm-gm': {
    read: (gm, stored) => ({
      provider: GM_ROUTE,
      apiKeyEnv: CREDENTIAL_REF,
      baseURL: text(gm.baseUrl),
      ...text(gm.provider) === '' ? {} : { displayName: gm.provider },
      models: catalog(gm, stored),
    }),
    write: (section) => {
      const [model = '', ...rest] = (Array.isArray(section.models) ? section.models : []).map((entry) => entry.id);
      return {
        baseUrl: text(section.baseURL),
        provider: text(section.displayName),
        ...Array.isArray(section.models) ? { model, fallbackModels: rest.join(', ') } : {},
      };
    },
    keep: ({ models = [], ...rest }) => ({
      ...omit(rest, ['provider', 'baseURL', 'displayName', 'apiKeyEnv']),
      ...described(models).length === 0 ? {} : { models: described(models) },
    }),
  },
  'agent-default-model': {
    read: (gm) => ({ provider: GM_ROUTE, model: text(gm.model) }),
    write: (section, gm) => promote(gm, text(section.model).trim()),
    keep: (section) => omit(section, ['provider', 'model']),
  },
};

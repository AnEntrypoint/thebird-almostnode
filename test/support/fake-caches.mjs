const urlOf = (request) => request?.url ?? String(request);

export const fakeCaches = () => {
  const stores = new Map();
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      match: async (request) => store.get(urlOf(request))?.clone(),
      put: async (request, response) => {
        store.set(urlOf(request), new Response(await response.arrayBuffer(), { status: response.status, headers: response.headers }));
      },
      delete: async (request) => store.delete(urlOf(request)),
    };
  };
  return { open, keys: async () => [...stores.keys()], delete: async (name) => stores.delete(name), stores };
};

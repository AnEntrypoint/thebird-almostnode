let provider = null;

export const registerLocalServers = (next) => {
  provider = next;
};

export const hasLocalServer = (port) => provider?.servers().includes(port) === true;

export const requestLocalServer = (port, request) => {
  if (!provider) throw new Error(`nothing is listening on port ${port}`);
  return provider.request(port, request);
};

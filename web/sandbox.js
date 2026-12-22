export const DEFAULT_SANDBOX = 'default';
export const SANDBOX_PARAM = 'sandbox';
const ID = /^[A-Za-z0-9-]{1,40}$/;

export const validSandboxId = (id) => typeof id === 'string' && ID.test(id);

export function sandboxId(search = globalThis.location?.search ?? '') {
  const id = new URLSearchParams(search).get(SANDBOX_PARAM);
  if (id === null || id === '') return DEFAULT_SANDBOX;
  if (!validSandboxId(id)) throw new Error(`invalid sandbox id ${JSON.stringify(id)}: use 1 to 40 letters, digits or dashes`);
  return id;
}

const mountOf = (base) => (id = sandboxId()) => (id === DEFAULT_SANDBOX ? base : `${base}--${id}`);

export const workspaceMount = mountOf('thebird-workspace');

export const freddieMount = mountOf('thebird-freddie');

export const machineDisk = (id) => `thebird-${id}`;

export const tailscaleKey = (id) => `thebird.tailscale.${id}`;

export function withSandbox(href, base, search = globalThis.location?.search ?? '') {
  const url = new URL(href, base);
  const id = sandboxId(search);
  if (id !== DEFAULT_SANDBOX) url.searchParams.set(SANDBOX_PARAM, id);
  return url.href;
}

import { endpoint } from './thebird-base.js';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

export const desktopOffered = async () => {
  if (!LOOPBACK.has(globalThis.location?.hostname)) return false;
  try {
    const response = await fetch(endpoint('desktop'));
    return response.ok && (await response.json()).desktop === true;
  } catch {
    return false;
  }
};

export const desktopCall = async (op, args = {}, { signal } = {}) => {
  const response = await fetch(endpoint('desktop'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op, args }), signal });
  const reply = await response.json();
  if (!response.ok) throw new Error(reply.error);
  return reply.value;
};

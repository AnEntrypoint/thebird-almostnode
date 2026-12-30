import { PROVIDERS } from './providers.js';

const OPENROUTER = PROVIDERS.find((provider) => provider.id === 'openrouter');
const PENDING = 'thebird.openrouter.signin';
const RETURNED = ['code', 'state', 'error'];

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const secret = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const challengeOf = async (verifier) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));

export const returnAddress = (href) => {
  const url = new URL(href);
  for (const name of RETURNED) url.searchParams.delete(name);
  url.hash = '';
  return url.href;
};

const pendingIn = (storage) => {
  try {
    return JSON.parse(storage.getItem(PENDING) ?? 'null');
  } catch {
    return null;
  }
};

export const beginSignIn = async (win = window) => {
  const verifier = secret();
  const state = secret();
  win.localStorage.setItem(PENDING, JSON.stringify({ verifier, state }));
  const url = new URL('/auth', OPENROUTER.baseUrl);
  url.search = new URLSearchParams({ callback_url: returnAddress(win.location.href), code_challenge: await challengeOf(verifier), code_challenge_method: 'S256', state });
  if (win.top === win) win.location.assign(url.href);
  else win.open(url.href, '_blank', 'noopener');
};

export const finishSignIn = async (win = window) => {
  const url = new URL(win.location.href);
  const [code, state] = [url.searchParams.get('code'), url.searchParams.get('state')];
  const pending = pendingIn(win.localStorage);
  if (!code && !(pending && url.searchParams.has('error'))) return null;
  if (!pending && !state) return null;
  win.history.replaceState(win.history.state, '', returnAddress(url.href));
  if (!pending || (state !== null && state !== pending.state)) throw new Error('This OpenRouter sign-in did not start in this browser; sign in again');
  win.localStorage.removeItem(PENDING);
  if (!code) throw new Error('OpenRouter sign-in was not completed');
  const response = await win.fetch(`${OPENROUTER.baseUrl}/auth/keys`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: pending.verifier, code_challenge_method: 'S256' }) });
  if (!response.ok) throw new Error(`OpenRouter refused the sign-in (HTTP ${response.status}); sign in again`);
  const { key } = await response.json();
  if (typeof key !== 'string' || !key) throw new Error('OpenRouter returned no key; sign in again');
  return key;
};

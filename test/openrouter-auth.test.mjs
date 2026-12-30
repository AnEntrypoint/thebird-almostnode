import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { beginSignIn, finishSignIn, returnAddress } from '../web/openrouter-auth.js';

const pageAt = (href, { replies = [], framed = false } = {}) => {
  const held = new Map();
  const page = {
    opened: [],
    requests: [],
    localStorage: { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => held.set(key, String(value)), removeItem: (key) => held.delete(key) },
    location: { href, assign: (url) => page.opened.push({ url, tab: false }) },
    history: { state: null, replaceState: (state, title, url) => { page.location.href = url; } },
    open: (url) => page.opened.push({ url, tab: true }),
    fetch: async (url, init) => {
      page.requests.push({ url, body: JSON.parse(init.body) });
      return replies.shift();
    },
  };
  page.top = framed ? {} : page;
  return page;
};

const returned = (page, params) => {
  const url = new URL(page.location.href);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  page.location.href = url.href;
};

test('sign-in returns to the same page under its base path and exchanges the code with the PKCE verifier', async () => {
  const page = pageAt('https://user.github.io/thebird/web/terminal.html?sandbox=two#top', { replies: [Response.json({ key: 'made-up-signed-in' })] });
  await beginSignIn(page);
  const sent = new URL(page.opened[0].url);
  assert.equal(`${sent.origin}${sent.pathname}`, 'https://openrouter.ai/auth');
  assert.equal(sent.searchParams.get('callback_url'), 'https://user.github.io/thebird/web/terminal.html?sandbox=two');
  assert.equal(sent.searchParams.get('code_challenge_method'), 'S256');
  returned(page, { code: 'the-code', state: sent.searchParams.get('state') });
  assert.equal(await finishSignIn(page), 'made-up-signed-in');
  assert.equal(page.location.href, 'https://user.github.io/thebird/web/terminal.html?sandbox=two');
  const [{ url, body }] = page.requests;
  assert.equal(url, 'https://openrouter.ai/api/v1/auth/keys');
  assert.equal(body.code, 'the-code');
  assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'), sent.searchParams.get('code_challenge'));
  returned(page, { code: 'replayed', state: sent.searchParams.get('state') });
  await assert.rejects(finishSignIn(page), /did not start in this browser/);
  assert.equal(page.requests.length, 1);
});

test('a code with another state is refused without a request, and a refused exchange says so', async () => {
  const page = pageAt('https://example.test/terminal.html', { replies: [new Response('no', { status: 403 })] });
  await beginSignIn(page);
  const state = new URL(page.opened[0].url).searchParams.get('state');
  returned(page, { code: 'c', state: 'forged' });
  await assert.rejects(finishSignIn(page), /did not start in this browser/);
  assert.equal(page.requests.length, 0);
  returned(page, { code: 'c', state });
  await assert.rejects(finishSignIn(page), /HTTP 403/);
});

test('a page opened without a sign-in answer does nothing, and a framed page opens the sign-in in a new tab', async () => {
  assert.equal(await finishSignIn(pageAt('https://example.test/terminal.html?run=ls')), null);
  assert.equal(await finishSignIn(pageAt('https://example.test/terminal.html?code=unrelated')), null);
  const page = pageAt('https://example.test/terminal.html', { framed: true });
  await beginSignIn(page);
  assert.equal(page.opened[0].tab, true);
  assert.equal(returnAddress('https://a.test/x?code=1&state=2&keep=3'), 'https://a.test/x?keep=3');
});

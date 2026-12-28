const GITHUB_SHORTHAND = /^(?:github:)?([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:#(.+))?$/;
const GIT_URL = /^(?:git\+)?(?:https?|ssh|git):\/\/(?:[^@/]+@)?github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:#(.+))?$/;

export const isScoped = (name) => name.startsWith('@');

export const splitSpec = (text) => {
  const start = isScoped(text) ? text.indexOf('/') + 1 : 0;
  const at = text.indexOf('@', Math.max(start, 1));
  if (at === -1) return { name: text, spec: '' };
  return { name: text.slice(0, at), spec: text.slice(at + 1) };
};

const github = (match) => ({ type: 'git', host: 'github', owner: match[1], repo: match[2], ref: match[3] ?? 'HEAD' });

export const classifySpec = (spec) => {
  const text = String(spec ?? '').trim();
  if (text.startsWith('npm:')) {
    const inner = splitSpec(text.slice(4));
    return { type: 'alias', target: inner.name, range: inner.spec || 'latest' };
  }
  if (text.startsWith('file:')) return { type: 'file', path: text.slice(5) };
  if (text.startsWith('link:')) return { type: 'link', path: text.slice(5) };
  if (/^(\.{1,2}\/|\/|~\/)/.test(text) || text === '.' || text === '..') return { type: 'file', path: text };
  if (/^https?:\/\//.test(text) && !GIT_URL.test(text)) return { type: 'url', url: text };
  const gitUrl = GIT_URL.exec(text);
  if (gitUrl) return github(gitUrl);
  if (text.startsWith('github:') || (text.includes('/') && !text.startsWith('@'))) {
    const match = GITHUB_SHORTHAND.exec(text);
    if (match) return github(match);
  }
  return { type: 'registry', range: text === '' ? 'latest' : text };
};

export const parseRequest = (argument) => {
  const text = String(argument).trim();
  const direct = classifySpec(text);
  if (direct.type !== 'registry' && direct.type !== 'alias') return { name: null, spec: text };
  if (/^[./~]/.test(text)) return { name: null, spec: text };
  const { name, spec } = splitSpec(text);
  return { name, spec };
};

export const tarballUrlFor = (git) => `https://codeload.github.com/${git.owner}/${git.repo}/tar.gz/${git.ref}`;

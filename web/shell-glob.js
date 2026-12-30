import { posix } from 'gm-lib';

export const hasGlob = (text) => /[*?[]/.test(text);

export const globRegex = (pattern, { segment = false } = {}) => {
  let source = '';
  for (let at = 0; at < pattern.length; at++) {
    const char = pattern[at];
    const close = char === '[' ? pattern.indexOf(']', at + 2) : -1;
    if (char === '*') source += segment ? '[^/]*' : '.*';
    else if (char === '?') source += segment ? '[^/]' : '.';
    else if (close !== -1) {
      source += `[${pattern.slice(at + 1, close).replace(/^!/, '^').replaceAll('\\', '\\\\')}]`;
      at = close;
    } else source += char.replace(/[\\^$.*+?()[\]{}|]/, '\\$&');
  }
  return new RegExp(`^${source}$`, 's');
};

export const expandGlob = async (fs, cwd, pattern) => {
  const absolute = pattern.startsWith('/');
  let found = [absolute ? '/' : ''];
  for (const part of pattern.split('/').filter(Boolean)) {
    const next = [];
    for (const base of found) {
      const child = (name) => (base === '' ? name : posix.join(base, name));
      if (!hasGlob(part)) {
        if (await fs.exists(posix.resolve(cwd, child(part)))) next.push(child(part));
        continue;
      }
      const names = await fs.readdir(posix.resolve(cwd, base || '.')).catch(() => []);
      const regex = globRegex(part, { segment: true });
      for (const name of [...names].sort()) if (regex.test(name) && (part.startsWith('.') || !name.startsWith('.'))) next.push(child(name));
    }
    found = next;
  }
  return found;
};

export const parseEnv = (text) => {
  const values = {};
  let rest = String(text).replace(/\r\n?/g, '\n').trim();
  while (rest !== '') {
    rest = rest.trimStart();
    if (rest.startsWith('#')) {
      const end = rest.indexOf('\n');
      if (end === -1) break;
      rest = rest.slice(end + 1);
      continue;
    }
    const equals = rest.indexOf('=');
    const line = rest.indexOf('\n');
    if (equals === -1 || (line !== -1 && line < equals)) {
      if (line === -1) break;
      rest = rest.slice(line + 1);
      continue;
    }
    const key = rest.slice(0, equals).trim().replace(/^export\s+/, '');
    rest = rest.slice(equals + 1);
    if (key === '') continue;
    rest = rest.replace(/^[^\S\n]+/, '');
    if (rest === '' || rest[0] === '\n') {
      values[key] = '';
      continue;
    }
    const mark = rest[0];
    if (mark === '"' || mark === "'" || mark === '`') {
      const close = rest.indexOf(mark, 1);
      if (close !== -1) {
        const inner = rest.slice(1, close);
        values[key] = mark === '"' ? inner.replaceAll('\\n', '\n') : inner;
        const end = rest.indexOf('\n', close + 1);
        rest = end === -1 ? '' : rest.slice(end + 1);
        continue;
      }
    }
    const end = rest.indexOf('\n');
    const value = end === -1 ? rest : rest.slice(0, end);
    const comment = value.indexOf('#');
    values[key] = (comment === -1 ? value : value.slice(0, comment)).trim();
    rest = end === -1 ? '' : rest.slice(end + 1);
  }
  return values;
};

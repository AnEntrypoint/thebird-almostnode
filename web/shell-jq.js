const VALUED = new Set(['-f', '--from-file', '--indent', '--tab-size', '-L']);
const PAIRED = new Set(['--arg', '--argjson', '--slurpfile', '--rawfile']);
const REST = new Set(['--args', '--jsonargs']);

const stringEnd = (text, at) => {
  let depth = 0;
  for (let i = at + 1; i < text.length; i++) {
    if (text[i] === '\\' && text[i + 1] === '(') {
      depth += 1;
      i += 1;
    } else if (text[i] === '\\') i += 1;
    else if (text[i] === ')' && depth > 0) depth -= 1;
    else if (text[i] === '"' && depth === 0) return i + 1;
  }
  return text.length;
};

const closing = (text, open) => {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '"') i = stringEnd(text, i) - 1;
    else if (text[i] === '(') depth += 1;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return -1;
};

export const sortedGroups = (filter) => {
  let out = '';
  for (let at = 0; at < filter.length;) {
    if (filter[at] === '"') {
      const end = stringEnd(filter, at);
      out += filter.slice(at, end);
      at = end;
      continue;
    }
    const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(filter.slice(at))?.[0];
    if (!word) {
      out += filter[at++];
      continue;
    }
    const prefixed = at > 0 && /[.$A-Za-z0-9_]/.test(filter[at - 1]);
    const after = at + word.length;
    if (!prefixed && word === 'group_by' && filter[after] === '(') {
      const end = closing(filter, after);
      if (end !== -1) {
        const inner = sortedGroups(filter.slice(after + 1, end));
        out += `(sort_by(${inner}) | group_by(${inner}))`;
        at = end + 1;
        continue;
      }
    }
    if (!prefixed && word === 'unique' && !/^\s*\(/.test(filter.slice(after))) out += '(unique | sort)';
    else out += word;
    at = after;
  }
  return out;
};

export const jqOrdering = (name, execute) => {
  if (name !== 'jq') return execute;
  return (args, ctx) => {
    const next = [...args];
    for (let at = 0; at < next.length; at++) {
      const arg = next[at];
      if (arg === '--') {
        if (at + 1 < next.length) next[at + 1] = sortedGroups(next[at + 1]);
        break;
      }
      if (REST.has(arg)) break;
      if (VALUED.has(arg)) {
        if (arg === '-f' || arg === '--from-file') return execute(args, ctx);
        at += 1;
      } else if (PAIRED.has(arg)) at += 2;
      else if (!arg.startsWith('-') || arg === '-') {
        next[at] = sortedGroups(arg);
        break;
      }
    }
    return execute(next, ctx);
  };
};

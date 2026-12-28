const ALIASES = { c: 'continue', s: 'session', m: 'model', p: 'prompt', f: 'file', h: 'help', v: 'version', n: 'max-count' };
const BOOLEANS = new Set(['continue', 'auto', 'yolo', 'dangerously-skip-permissions', 'thinking', 'help', 'version', 'fork', 'archived', 'standalone', 'print-logs']);
const REPEATED = new Set(['file']);

export class Usage extends Error {}

export const parse = (argv) => {
  const flags = { file: [] };
  const words = [];
  for (let at = 0; at < argv.length; at += 1) {
    const arg = argv[at];
    if (arg === '--') {
      words.push(...argv.slice(at + 1));
      break;
    }
    if (!arg.startsWith('-') || arg === '-') {
      words.push(arg);
      continue;
    }
    const [head, ...tail] = arg.replace(/^--?/, '').split('=');
    const name = arg.startsWith('--') ? head : ALIASES[head] ?? head;
    if (BOOLEANS.has(name)) {
      flags[name] = true;
      continue;
    }
    if (!['session', 'model', 'agent', 'format', 'title', 'file', 'prompt', 'max-count'].includes(name)) throw new Usage(`unknown option ${arg}`);
    const value = tail.length ? tail.join('=') : argv[(at += 1)];
    if (value === undefined) throw new Usage(`${arg} needs a value`);
    if (REPEATED.has(name)) flags[name].push(value);
    else flags[name] = value;
  }
  return { flags, words };
};

export const modelRef = (text) => {
  const [name, variant] = text.split('#');
  const cut = name.indexOf('/');
  if (cut < 1) throw new Usage(`a model is written provider/model, not ${text}`);
  return { providerID: name.slice(0, cut), id: name.slice(cut + 1), ...(variant && { variant }) };
};

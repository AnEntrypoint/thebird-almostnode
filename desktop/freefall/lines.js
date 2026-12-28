const SAME = {
  double_click: 'double', doubleclick: 'double', dblclick: 'double', right_click: 'click', rightclick: 'click', mouse_move: 'move', hover: 'move',
  key: 'press', hotkey: 'press', keypress: 'press', sleep: 'wait', write: 'type', finish: 'done',
};
const SILENT = new Set(['say', 'done', 'note', 'task', 'inspect', 'point']);
const ESCAPES = { n: '\n', t: '\t' };
const MOST_WAIT_MS = 10_000;

const bad = (why) => new Error(`bad_command: ${why}`);

const unquoted = (text) => {
  const [, , inside] = /^(["'])(.*)\1$/s.exec(text) ?? [];
  return inside === undefined ? text : inside.replace(/\\([nt"'\\])/g, (whole, letter) => ESCAPES[letter] ?? letter);
};

const combination = (text) => {
  const keys = text.replace(/\s/g, '').toLowerCase();
  return keys.endsWith('++') ? [...keys.slice(0, -2).split('+'), '+'] : keys === '+' ? ['+'] : keys.split('+');
};

export const parse = (line) => {
  const [, word, rest] = /^\s*([a-z_]+)(?![\w])[\s:(]*(.*?)\s*$/is.exec(line) ?? [];
  if (word === undefined) throw bad('no such instruction');
  const name = word.toLowerCase();
  const verb = SAME[name] ?? name;
  if (SILENT.has(verb)) return { verb: 'none' };
  if (rest.startsWith('#')) {
    const [, n, text] = /^#(\d+)\s*(.*)$/s.exec(rest) ?? [];
    if (verb === 'press' && n && !text) return { verb: 'click', n: Number(n), button: 'left', times: 1 };
    if (verb === 'focus' && n && !text) return { verb: 'click', n: Number(n), button: 'left', times: 1 };
    if (verb === 'type' && n && text) return { verb: 'type', n: Number(n), text: unquoted(text) };
    throw bad(`${verb} does not take an element number`);
  }
  const words = rest.split(/[\s,()]+/).filter(Boolean);
  const numbers = (count) => Array.from({ length: count }, (_, at) => {
    if (!/^-?\d+(\.\d+)?$/.test(words[at])) throw bad(`${verb} needs ${count} numbers`);
    return Number(words[at]);
  });

  switch (verb) {
    case 'move': return { verb, at: numbers(2) };
    case 'double': return { verb: 'click', at: numbers(2), button: 'left', times: 2 };
    case 'click': {
      const options = words.slice(2).map((text) => text.toLowerCase());
      return { verb, at: numbers(2), button: options.find((text) => /^(left|right|middle)$/.test(text)) ?? (name.startsWith('right') ? 'right' : 'left'), times: Number(options.find((text) => /^x[1-3]$/.test(text))?.[1] ?? 1) };
    }
    case 'drag': {
      const points = numbers(4);
      return { verb, at: points.slice(0, 2), to: points.slice(2) };
    }
    case 'scroll': {
      const points = numbers(4);
      return { verb, at: points.slice(0, 2), by: points.slice(2) };
    }
    case 'type': return { verb, text: unquoted(rest) };
    case 'open': return { verb, name: unquoted(rest).trim() };
    case 'press': return { verb, keys: combination(rest) };
    case 'hold':
    case 'release': return words[0]?.toLowerCase() === 'mouse' ? { verb, button: words[1]?.toLowerCase() ?? 'left' } : { verb, key: combination(rest)[0] };
    case 'wait': return { verb, ms: Math.min(MOST_WAIT_MS, numbers(1)[0]) };
    default: throw bad(`${verb} is not something this screen can do`);
  }
};

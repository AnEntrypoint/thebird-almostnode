import { failed } from './shell-options.js';

const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;
const hint = "Try 'getopt --help' for more information.\n";

const longsOf = (text) => text.split(/[\s,]+/).filter(Boolean).map((word) => {
  const [, name, colons] = /^(.*?)(:{0,2})$/.exec(word);
  return { name, takes: colons.length };
});

const scan = (words, { short, longs, alone, name }) => {
  const mode = /^[+-]/.exec(short)?.[0] ?? '';
  const letters = mode ? short.slice(1) : short;
  const kinds = new Map([...letters.matchAll(/([^:])(:{0,2})/g)].map(([, letter, colons]) => [letter, colons.length]));
  const options = [];
  const operands = [];
  const errors = [];
  const long = (text, dashes) => {
    const [typed, inline] = text.split(/=(.*)/s);
    const matches = longs.filter((one) => one.name.startsWith(typed));
    const found = matches.find((one) => one.name === typed) ?? (matches.length === 1 ? matches[0] : null);
    return { found, matches, inline, typed, dashes };
  };
  for (let at = 0; at < words.length; at++) {
    const word = words[at];
    if (word === '--') {
      operands.push(...words.slice(at + 1));
      break;
    }
    const single = alone && /^-[^-]./.test(word) ? long(word.slice(1), '-') : null;
    if (word.startsWith('--') || single?.found) {
      const { found, matches, inline, typed, dashes } = single?.found ? single : long(word.slice(2), '--');
      if (!found) {
        errors.push(matches.length ? `${name}: option '${word}' is ambiguous; possibilities: ${matches.map((one) => `'--${one.name}'`).join(' ')}\n` : `${name}: unrecognized option '--${typed}'\n`);
        continue;
      }
      if (found.takes === 0 && inline !== undefined) errors.push(`${name}: option '${dashes}${found.name}' doesn't allow an argument\n`);
      else if (found.takes === 1 && inline === undefined && at + 1 >= words.length) errors.push(`${name}: option '${dashes}${found.name}' requires an argument\n`);
      else options.push({ flag: `--${found.name}`, value: found.takes === 0 ? null : found.takes === 1 ? inline ?? words[++at] : inline ?? '' });
      continue;
    }
    if (!word.startsWith('-') || word === '-') {
      if (mode === '+') {
        operands.push(...words.slice(at));
        break;
      }
      if (mode === '-') options.push({ flag: null, value: word });
      else operands.push(word);
      continue;
    }
    for (let index = 1; index < word.length; index++) {
      const letter = word[index];
      const takes = kinds.get(letter);
      if (takes === undefined) {
        errors.push(`${name}: invalid option -- '${letter}'\n`);
        continue;
      }
      if (takes === 0) {
        options.push({ flag: `-${letter}`, value: null });
        continue;
      }
      const rest = word.slice(index + 1);
      if (takes === 1 && !rest && at + 1 >= words.length) errors.push(`${name}: option requires an argument -- '${letter}'\n`);
      else options.push({ flag: `-${letter}`, value: takes === 1 ? rest || words[++at] : rest });
      break;
    }
  }
  return { options, operands, errors };
};

const OWN = { alternative: 'a', help: 'h', longoptions: 'l', name: 'n', options: 'o', quiet: 'q', 'quiet-output': 'Q', shell: 's', test: 'T', unquoted: 'u' };
const OWN_LONGS = Object.keys(OWN).map((name) => ({ name, takes: ['longoptions', 'name', 'options', 'shell'].includes(name) ? 1 : 0 }));

export const getoptCommand = async (args) => {
  if (!args.length) return failed(`getopt: missing optstring argument\n${hint}`, 2);
  if (!args[0].startsWith('-') && !args[0].startsWith('+')) {
    const { options, operands, errors } = scan(args.slice(1), { short: args[0], longs: [], alone: false, name: 'getopt' });
    const words = [...options.flatMap(({ flag, value }) => (value === null ? [flag] : [flag, value])), '--', ...operands];
    return { stdout: ` ${words.join(' ')}\n`, stderr: errors.join(''), exitCode: errors.length ? 1 : 0 };
  }
  const own = scan(args, { short: '+ao:l:n:qQs:Tuh', longs: OWN_LONGS, alone: false, name: 'getopt' });
  if (own.errors.length) return failed(own.errors.join('') + hint, 2);
  const given = own.options.map(({ flag, value }) => [flag.startsWith('--') ? OWN[flag.slice(2)] : flag[1], value]);
  const get = (key) => given.filter(([flag]) => flag === key).at(-1)?.[1];
  const has = (key) => given.some(([flag]) => flag === key);
  if (has('T')) return { stdout: '', stderr: '', exitCode: 4 };
  if (has('h')) return { stdout: 'Usage:\n getopt <optstring> <parameters>\n getopt [options] [--] <optstring> <parameters>\n getopt [options] -o|--options <optstring> [options] [--] <parameters>\n', stderr: '', exitCode: 0 };
  const words = [...own.operands];
  const short = has('o') ? get('o') : words.shift();
  if (short === undefined) return failed(`getopt: missing optstring argument\n${hint}`, 2);
  const longs = given.filter(([flag]) => flag === 'l').flatMap(([, value]) => longsOf(value));
  const { options, operands, errors } = scan(words, { short, longs, alone: has('a'), name: get('n') ?? 'getopt' });
  const show = has('u') ? (text) => text : quoted;
  const shown = [...options.flatMap(({ flag, value }) => [...(flag === null ? [] : [flag]), ...(value === null ? [] : [show(value)])]), '--', ...operands.map(show)];
  return { stdout: has('Q') ? '' : ` ${shown.join(' ')}\n`, stderr: has('q') ? '' : errors.join(''), exitCode: errors.length ? 1 : 0 };
};

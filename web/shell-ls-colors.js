const DEFAULTS = { rs: '0', di: '01;34', ln: '01;36', pi: '33', so: '01;35', bd: '01;33', cd: '01;33', ex: '01;32', do: '01;35', su: '37;41', sg: '30;43', st: '37;44', ow: '34;42', tw: '30;42' };

const parsed = (text) => {
  const colors = { ...DEFAULTS };
  const endings = [];
  for (const part of text.split(':')) {
    const cut = part.indexOf('=');
    if (cut === -1) continue;
    const [key, value] = [part.slice(0, cut), part.slice(cut + 1)];
    if (key.startsWith('*')) endings.unshift([key.slice(1).toLowerCase(), value]);
    else colors[key] = value;
  }
  return { colors, endings };
};

const kindOf = (info) => {
  if (info.isDirectory) {
    const [sticky, open] = [info.mode & 0o1000, info.mode & 0o002];
    return sticky && open ? 'tw' : open ? 'ow' : sticky ? 'st' : 'di';
  }
  if (info.isSymbolicLink) return 'ln';
  if (info.isCharacterDevice) return 'cd';
  if (info.mode & 0o4000) return 'su';
  if (info.mode & 0o2000) return 'sg';
  return info.mode & 0o111 ? 'ex' : 'fi';
};

const set = (value) => value !== undefined && value !== '' && !/^0+$/.test(value);

export const listColors = (text) => {
  const { colors, endings } = parsed(text ?? '');
  const reset = `\x1b[${colors.rs}m`;
  let started = false;
  const colorOf = (info, name) => {
    const kind = kindOf(info);
    const color = kind === 'su' || kind === 'sg' ? (set(colors[kind]) ? colors[kind] : info.mode & 0o111 ? colors.ex : colors.fi) : colors[kind];
    if (kind !== 'fi') return color;
    return endings.find(([ending]) => name.toLowerCase().endsWith(ending))?.[1] ?? color;
  };
  return (entry, text, target = false) => {
    const info = target ? entry.target : entry.info;
    const broken = entry.kind === 'l' && !entry.target;
    const color = broken ? colors[target ? 'mi' : 'or'] ?? (target ? undefined : colors.ln) : info && entry.kind === 'l' && !target && colors.ln === 'target' ? colorOf(entry.target, entry.name) : info ? colorOf(info, target ? entry.link : entry.name) : undefined;
    if (!set(color)) return text;
    const lead = started ? '' : reset;
    started = true;
    return `${lead}\x1b[${color}m${text}${reset}`;
  };
};

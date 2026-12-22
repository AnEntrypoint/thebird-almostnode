const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const BEFORE_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const [SECOND, MINUTE, HOUR, DAY, MONTH, YEAR, WEEK_DAY, YEAR_DAY, SUMMER, OFFSET] = Array.from({ length: 10 }, (_, at) => at);
const EXPANDED = { c: '%a %b %e %H:%M:%S %Y', D: '%m/%d/%y', F: '%Y-%m-%d', r: '%I:%M:%S %p', R: '%H:%M', T: '%H:%M:%S', x: '%m/%d/%y', X: '%H:%M:%S' };
const NUMBERS = { C: [0, 99, 2], d: [1, 31, 2], e: [1, 31, 2], g: [0, 99, 2], G: [0, 9999, 4], H: [0, 23, 2], k: [0, 23, 2], I: [1, 12, 2], l: [1, 12, 2], j: [1, 366, 3], m: [1, 12, 2], M: [0, 59, 2], S: [0, 61, 2], u: [1, 7, 1], U: [0, 53, 2], V: [0, 53, 2], w: [0, 6, 1], W: [0, 53, 2], y: [0, 99, 2], Y: [0, 9999, 4] };
const DIRECT = { d: DAY, e: DAY, H: HOUR, k: HOUR, M: MINUTE, S: SECOND, w: WEEK_DAY };

const leap = (year) => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
const dayOfYear = (year, month, day) => BEFORE_MONTH[month] + (month > 1 && leap(year) ? 1 : 0) + day - 1;
const weekDay = (year, day) => {
  const first = new Date(0);
  first.setUTCFullYear(year, 0, 1 + day);
  return first.getUTCDay();
};

export const strptime = (text, format, set, LocalDate = Date) => {
  const found = {};
  let at = 0;
  const spaces = () => {
    while (/\s/.test(text[at] ?? '')) at++;
  };
  const number = ([least, most, digits]) => {
    spaces();
    let length = 0;
    while (length < digits && /[0-9]/.test(text[at + length] ?? '')) length++;
    while (length > 1 && Number(text.slice(at, at + length)) > most) length--;
    const value = Number(text.slice(at, at + length));
    if (length === 0 || value < least || value > most) return null;
    at += length;
    return value;
  };
  const named = (names) => {
    const rest = text.slice(at).toLowerCase();
    const which = names.findIndex((name) => rest.startsWith(name.slice(0, 3)));
    if (which === -1) return null;
    at += rest.startsWith(names[which]) ? names[which].length : 3;
    return which;
  };
  const matched = (pattern) => {
    const match = pattern.exec(text.slice(at));
    if (match) at += match[0].length;
    return match;
  };
  const special = {
    a: () => (found.weekDay = named(DAYS)) !== null,
    b: () => (found.month = named(MONTHS)) !== null,
    p: () => {
      const half = matched(/^([ap])\.?m\.?/i);
      if (half) found.afternoon = half[1].toLowerCase() === 'p';
      return half !== null;
    },
    s: () => {
      const seconds = matched(/^\s*(\d+)/);
      if (!seconds) return false;
      const date = new LocalDate(Number(seconds[1]) * 1000);
      Object.assign(found, { year: date.getFullYear(), month: date.getMonth(), [DAY]: date.getDate(), [HOUR]: date.getHours(), [MINUTE]: date.getMinutes(), [SECOND]: date.getSeconds() });
      return true;
    },
    z: () => {
      const zone = matched(/^\s*(?:(Z)|([+-])(\d\d):?(\d\d)?)/);
      if (zone) found.offset = zone[1] ? 0 : (zone[2] === '-' ? -1 : 1) * (Number(zone[3]) * 3600 + Number(zone[4] ?? 0) * 60);
      return zone !== null;
    },
    Z: () => matched(/^\s*\S*/) !== null,
    n: () => (spaces(), true),
    t: () => (spaces(), true),
    '%': () => matched(/^%/) !== null,
  };
  Object.assign(special, { A: special.a, B: special.b, h: special.b, P: special.p });
  const taken = {
    C: (value) => (found.century = value),
    I: (value) => Object.assign(found, { [HOUR]: value % 12, half: true }),
    j: (value) => (found.yearDay = value - 1),
    m: (value) => (found.month = value - 1),
    u: (value) => (found.weekDay = value % 7),
    U: (value) => (found.week = [value, 0]),
    w: (value) => (found.weekDay = value),
    W: (value) => (found.week = [value, 1]),
    y: (value) => (found.short = value),
    Y: (value) => Object.assign(found, { year: value, century: undefined, short: undefined }),
  };
  taken.l = taken.I;
  const matches = (pattern) => {
    for (let i = 0; i < pattern.length; i++) {
      if (/\s/.test(pattern[i])) spaces();
      else if (pattern[i] !== '%') {
        if (text[at++] !== pattern[i]) return false;
      } else {
        do i++; while (/[-_0^#EO]/.test(pattern[i] ?? ''));
        const kind = pattern[i];
        if (EXPANDED[kind]) {
          if (!matches(EXPANDED[kind])) return false;
        } else if (NUMBERS[kind]) {
          const value = number(NUMBERS[kind]);
          if (value === null) return false;
          if (kind in taken) taken[kind](value);
          else if (kind in DIRECT) found[DIRECT[kind]] = value;
        } else if (!special[kind]?.()) return false;
      }
    }
    return true;
  };
  if (!matches(format)) return null;

  if (found.half && found.afternoon) found[HOUR] += 12;
  if (found.short !== undefined) found.year = found.century !== undefined ? found.century * 100 + found.short : found.short + (found.short >= 69 ? 1900 : 2000);
  else if (found.century !== undefined) found.year = found.century * 100;
  const year = found.year ?? 1900;
  const dated = found.month !== undefined && found[DAY] !== undefined;
  if (!dated && found.week && found.weekDay !== undefined) {
    const [week, first] = found.week;
    found.yearDay = ((7 - (weekDay(year, 0) - first)) % 7) + (week - 1) * 7 + ((found.weekDay - first + 7) % 7);
  }
  if (!dated && found.yearDay !== undefined) {
    const month = BEFORE_MONTH.findLastIndex((_, index) => dayOfYear(year, index, 1) <= found.yearDay);
    found.month ??= month;
    found[DAY] ??= found.yearDay - dayOfYear(year, month, 1) + 1;
  }
  const known = found.year !== undefined || found.month !== undefined || found[DAY] !== undefined;
  if (known) {
    found.yearDay ??= dayOfYear(year, found.month ?? 0, found[DAY] ?? 0);
    found.weekDay ??= weekDay(year, dayOfYear(year, found.month ?? 0, found[DAY] ?? 0));
  }
  for (const field of [SECOND, MINUTE, HOUR, DAY]) if (found[field] !== undefined) set(field, found[field]);
  if (found.month !== undefined) set(MONTH, found.month);
  if (found.year !== undefined) set(YEAR, found.year - 1900);
  if (found.weekDay !== undefined) set(WEEK_DAY, found.weekDay);
  if (found.yearDay !== undefined) set(YEAR_DAY, found.yearDay);
  set(SUMMER, 0);
  if (found.offset !== undefined) set(OFFSET, found.offset);
  return text.slice(0, at);
};

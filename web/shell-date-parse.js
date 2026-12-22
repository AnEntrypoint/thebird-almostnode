const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const UNITS = { year: ['months', 12], month: ['months', 1], fortnight: ['days', 14], week: ['days', 7], day: ['days', 1], hour: ['seconds', 3600], minute: ['seconds', 60], min: ['seconds', 60], second: ['seconds', 1], sec: ['seconds', 1] };
const ORDINALS = { last: -1, this: 0, next: 1, first: 1, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12 };
const DAY_WORDS = { tomorrow: 1, yesterday: -1, today: 0, now: 0 };

const monthOf = (word) => {
  const at = MONTHS.indexOf(word.slice(0, 3));
  return at >= 0 && (word.length === 3 || word === 'sept' || new Date(Date.UTC(2000, at, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }).toLowerCase() === word) ? at : -1;
};

const weekdayOf = (word) => {
  const at = WEEKDAYS.indexOf(word.replace(/\.$/, '').slice(0, 3));
  if (at < 0) return -1;
  const full = new Date(Date.UTC(2023, 0, 1 + at)).toLocaleString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase();
  return word.length === 3 || full === word || ['tues', 'wednes', 'thur', 'thurs'].includes(word) ? at : -1;
};

const unitOf = (word) => UNITS[word.replace(/s$/, '')] ?? UNITS[word] ?? null;

const zoneParts = (zone, ms) => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ms));
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  return { year: get('year'), month: get('month') - 1, day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
};

const offsetAt = (zone, ms) => {
  const local = zoneParts(zone, ms);
  return Date.UTC(local.year, local.month, local.day, local.hour, local.minute, local.second) - Math.floor(ms / 1000) * 1000;
};

const fromLocal = (zone, { year, month, day, hour, minute, second }) => {
  const guess = Date.UTC(year, month, day, hour, minute, second);
  const first = guess - offsetAt(zone, guess);
  return guess - offsetAt(zone, first);
};

const nanosOf = (digits) => (digits ?? '').padEnd(9, '0').slice(0, 9);

const fullYear = (text) => (text.length <= 2 ? (Number(text) < 69 ? 2000 : 1900) + Number(text) : Number(text));

function readDate(words, at, found) {
  const word = words[at];
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(word) ?? /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(word);
  if (match) return { date: { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) }, used: 1 };
  match = /^(\d{4})(\d\d)(\d\d)$/.exec(word);
  if (match) return { date: { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) }, used: 1 };
  match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(word);
  if (match) return { date: { year: match[3] ? fullYear(match[3]) : null, month: Number(match[1]) - 1, day: Number(match[2]) }, used: 1 };
  match = /^(\d{4})-(\d{1,2})-(\d{1,2})t(\d{1,2}):(\d\d)(?::(\d\d)(?:[.,](\d+))?)?(z|[+-]\d\d:?\d\d)?$/.exec(word);
  if (match) {
    found.time = { hour: Number(match[4]), minute: Number(match[5]), second: Number(match[6] ?? 0), nanos: nanosOf(match[7]) };
    if (match[8]) found.zone = zoneMinutes(match[8]);
    return { date: { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) }, used: 1 };
  }
  const month = monthOf(word.replace(/[.,]$/, ''));
  if (month >= 0 && /^\d{1,2},?$/.test(words[at + 1] ?? '')) {
    const year = /^\d{4}$/.test(words[at + 2] ?? '') ? Number(words[at + 2]) : null;
    return { date: { year, month, day: Number(words[at + 1].replace(',', '')) }, used: year === null ? 2 : 3 };
  }
  if (/^\d{1,2}$/.test(word) && monthOf((words[at + 1] ?? '').replace(/[.,]$/, '')) >= 0) {
    const year = /^\d{4}$/.test(words[at + 2] ?? '') ? Number(words[at + 2]) : null;
    return { date: { year, month: monthOf(words[at + 1].replace(/[.,]$/, '')), day: Number(word) }, used: year === null ? 2 : 3 };
  }
  return null;
}

const zoneMinutes = (text) => {
  if (/^(z|utc|gmt|ut)$/.test(text)) return 0;
  const match = /^([+-])(\d\d):?(\d\d)$/.exec(text);
  return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : null;
};

function readTime(words, at) {
  const word = words[at];
  let match = /^(\d{1,2}):(\d\d)(?::(\d\d)(?:[.,](\d+))?)?(am|pm)?$/.exec(word);
  let used = 1;
  if (!match) {
    match = /^(\d{1,2})(am|pm)$/.exec(word);
    if (!match) return null;
    match = [match[0], match[1], '0', '0', undefined, match[2]];
  }
  let meridiem = match[5];
  if (!meridiem && /^(am|pm)$/.test(words[at + 1] ?? '')) {
    meridiem = words[at + 1];
    used = 2;
  }
  let hour = Number(match[1]);
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (meridiem === 'pm' ? 12 : 0);
  }
  if (hour > 23 || Number(match[2]) > 59 || Number(match[3] ?? 0) > 60) return { time: null, used };
  return { time: { hour, minute: Number(match[2]), second: Number(match[3] ?? 0), nanos: nanosOf(match[4]) }, used };
}

export function gnuDateStamp(text, { zone, nowMs }) {
  const words = text.trim().toLowerCase().replace(/,(?=\s|$)/g, '').split(/\s+/).filter(Boolean);
  const found = { date: null, time: null, zone: null, epoch: null, months: 0, days: 0, seconds: 0, weekday: null, relative: false };
  if (words.length === 0) found.time = { hour: 0, minute: 0, second: 0 };
  let last = null;
  for (let at = 0; at < words.length;) {
    const word = words[at];
    const epoch = /^@(-?\d+)(?:[.,](\d+))?$/.exec(word);
    if (epoch && at === 0 && words.length === 1) {
      const part = Number(nanosOf(epoch[2]));
      const negative = epoch[1].startsWith('-') && part > 0;
      found.epoch = Number(epoch[1]) - (negative ? 1 : 0);
      found.nanos = negative ? String(1e9 - part).padStart(9, '0') : nanosOf(epoch[2]);
      at++;
      continue;
    }
    if (!found.date) {
      const date = readDate(words, at, found);
      if (date) {
        found.date = date.date;
        at += date.used;
        continue;
      }
    }
    if (!found.time) {
      const time = readTime(words, at);
      if (time && !time.time) return Number.NaN;
      if (time) {
        found.time = time.time;
        at += time.used;
        const offset = /^([+-])(\d{1,2})$/.exec(words[at] ?? '');
        if (found.zone === null && offset) {
          found.zone = (offset[1] === '-' ? -60 : 60) * Number(offset[2]);
          at++;
        } else if (found.zone === null && zoneMinutes(words[at] ?? '') !== null) found.zone = zoneMinutes(words[at++]);
        continue;
      }
    }
    if (found.zone === null && /^(utc|gmt|z|ut)$/.test(word)) {
      found.zone = 0;
      at++;
      continue;
    }
    if (/^\d{4}$/.test(word) && found.date && found.date.year === null) {
      found.date.year = Number(word);
      at++;
      continue;
    }
    if (word in DAY_WORDS) {
      found.days += DAY_WORDS[word];
      found.relative = true;
      at++;
      continue;
    }
    if (word === 'ago' && last) {
      found[last.kind] -= 2 * last.amount;
      last = null;
      at++;
      continue;
    }
    const ordinal = ORDINALS[word];
    const target = ordinal !== undefined ? words[at + 1] ?? '' : word;
    const weekday = weekdayOf(target);
    if (weekday >= 0 && !found.weekday) {
      found.weekday = { day: weekday, ordinal: ordinal ?? 0 };
      at += ordinal !== undefined ? 2 : 1;
      continue;
    }
    const sign = /^[+-]$/.test(word) ? word : null;
    const numeric = /^([+-]?)(\d+)$/.exec(sign ? words[at + 1] ?? '' : word);
    const count = ordinal !== undefined ? ordinal : numeric ? Number(numeric[2]) * ((sign ?? numeric[1]) === '-' ? -1 : 1) : null;
    const unitAt = at + (sign ? 2 : 1);
    const unit = count !== null ? unitOf(words[ordinal !== undefined ? at + 1 : unitAt] ?? '') : unitOf(word);
    if (unit) {
      const amount = (count ?? 1) * unit[1];
      found[unit[0]] += amount;
      found.relative = true;
      last = { kind: unit[0], amount };
      at = count === null ? at + 1 : ordinal !== undefined ? at + 2 : unitAt + 1;
      continue;
    }
    return null;
  }
  let ms;
  if (found.epoch !== null) ms = found.epoch * 1000;
  else {
    const now = zoneParts(zone, nowMs);
    const date = found.date ? { ...found.date, year: found.date.year ?? now.year } : { year: now.year, month: now.month, day: now.day };
    if (date.month < 0 || date.month > 11 || date.day < 1 || date.day > new Date(Date.UTC(date.year, date.month + 1, 0)).getUTCDate()) return Number.NaN;
    const time = found.time ?? (found.date || found.weekday ? { hour: 0, minute: 0, second: 0 } : { hour: now.hour, minute: now.minute, second: now.second });
    const fields = { ...date, ...time };
    ms = found.zone !== null ? Date.UTC(fields.year, fields.month, fields.day, fields.hour, fields.minute, fields.second) - found.zone * 60000 : fromLocal(zone, fields);
    const shown = zoneParts(found.zone !== null ? 'UTC' : zone, found.zone !== null ? ms + found.zone * 60000 : ms);
    if (shown.hour !== fields.hour || shown.minute !== fields.minute || shown.day !== fields.day) return Number.NaN;
  }
  if (found.weekday && !found.date) {
    const local = zoneParts(zone, ms);
    const today = new Date(Date.UTC(local.year, local.month, local.day)).getUTCDay();
    const ahead = (found.weekday.day - today + 7) % 7;
    const ordinal = found.weekday.ordinal;
    const shift = ordinal < 0 ? -(((today - found.weekday.day + 7) % 7) || 7) + (ordinal + 1) * 7 : ahead + Math.max(0, ordinal - (ahead === 0 ? 0 : 1)) * 7;
    ms = fromLocal(zone, { ...local, day: local.day + shift });
  }
  if (found.months || found.days) {
    const frame = found.zone !== null ? 'UTC' : zone;
    const local = zoneParts(frame, ms);
    ms = fromLocal(frame, { ...local, month: local.month + found.months, day: local.day + found.days }) + (ms % 1000);
  }
  return { seconds: Math.floor((ms + found.seconds * 1000) / 1000), nanos: found.nanos ?? found.time?.nanos ?? '000000000' };
}

export function gnuDateSeconds(text, options) {
  const stamp = gnuDateStamp(text, options);
  return stamp === null || Number.isNaN(stamp) ? stamp : stamp.seconds;
}

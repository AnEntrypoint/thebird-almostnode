import { TypeError, ValueError, cls, takeKw, tup } from './core.js';

const MICRO = 1000000;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n, w = 2) => String(n).padStart(w, '0');
const DAY_MS = 86400000;

export const timedelta = cls(
  class timedelta {
    constructor(...args) {
      const named = takeKw(args) ?? {};
      const names = ['days', 'seconds', 'microseconds', 'milliseconds', 'minutes', 'hours', 'weeks'];
      const scale = [86400 * MICRO, MICRO, 1, 1000, 60 * MICRO, 3600 * MICRO, 604800 * MICRO];
      this.us = Math.round(names.reduce((total, name, i) => total + (args[i] ?? named[name] ?? 0) * scale[i], 0));
    }
    get days() {
      return Math.floor(this.us / (86400 * MICRO));
    }
    get seconds() {
      return Math.floor((this.us - this.days * 86400 * MICRO) / MICRO);
    }
    get microseconds() {
      return ((this.us % MICRO) + MICRO) % MICRO;
    }
    total_seconds() {
      return this.us / MICRO;
    }
    __add__(other) {
      if (other instanceof timedelta) return new timedelta(0, 0, this.us + other.us);
      return other.__add__(this);
    }
    __radd__(other) {
      return this.__add__(other);
    }
    __sub__(other) {
      return new timedelta(0, 0, this.us - other.us);
    }
    __neg__() {
      return new timedelta(0, 0, -this.us);
    }
    __mul__(n) {
      return new timedelta(0, 0, this.us * n);
    }
    __truediv__(other) {
      return other instanceof timedelta ? this.us / other.us : new timedelta(0, 0, this.us / other);
    }
    __floordiv__(other) {
      return Math.floor(this.us / other.us);
    }
    __eq__(other) {
      return other instanceof timedelta && other.us === this.us;
    }
    __lt__(other) {
      return this.us < other.us;
    }
    __bool__() {
      return this.us !== 0;
    }
    __hashkey__() {
      return `td:${this.us}`;
    }
  },
);

export const timezone = cls(
  class timezone {
    constructor(offset, name = null) {
      this.offset = offset;
      this.label = name;
    }
    utcoffset() {
      return this.offset;
    }
    tzname() {
      if (this.label !== null) return this.label;
      const total = this.offset.total_seconds() / 60;
      if (total === 0) return 'UTC';
      const sign = total < 0 ? '-' : '+';
      return `UTC${sign}${pad(Math.floor(Math.abs(total) / 60))}:${pad(Math.abs(total) % 60)}`;
    }
  },
);
timezone.utc = new timezone(new timedelta(0), 'UTC');

const utcDay = (y, m, d) => {
  const at = new Date(Date.UTC(2000, m - 1, d));
  at.setUTCFullYear(y, m - 1, d);
  return at.getTime() / DAY_MS;
};
const validDay = (y, m, d) => {
  if (y < 1 || y > 9999) throw new ValueError(`year ${y} is out of range`);
  if (m < 1 || m > 12) throw new ValueError('month must be in 1..12');
  const at = new Date(utcDay(y, m, d) * DAY_MS);
  if (at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) throw new ValueError('day is out of range for month');
};

const format = (when, spec) =>
  spec.replace(/%([a-zA-Z%])/g, (whole, key) => {
    switch (key) {
      case 'Y': return String(when.year);
      case 'm': return pad(when.month);
      case 'd': return pad(when.day);
      case 'H': return pad(when.hour ?? 0);
      case 'M': return pad(when.minute ?? 0);
      case 'S': return pad(when.second ?? 0);
      case 'f': return pad(when.microsecond ?? 0, 6);
      case 'y': return pad(when.year % 100);
      case 'I': return pad(((when.hour ?? 0) % 12) || 12);
      case 'p': return (when.hour ?? 0) < 12 ? 'AM' : 'PM';
      case 'A': return DAYS[when.weekday()];
      case 'a': return DAYS[when.weekday()].slice(0, 3);
      case 'B': return MONTHS[when.month - 1];
      case 'b': return MONTHS[when.month - 1].slice(0, 3);
      case 'j': return pad(utcDay(when.year, when.month, when.day) - utcDay(when.year, 1, 1) + 1, 3);
      case 'Z': return when.tzname?.() ?? '';
      case 'z': {
        const offset = when.utcoffset?.();
        if (!offset) return '';
        const minutes = offset.total_seconds() / 60;
        return `${minutes < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}${pad(Math.abs(minutes) % 60)}`;
      }
      case '%': return '%';
      default: return whole;
    }
  });

export const date = cls(
  class date {
    constructor(year, month, day) {
      validDay(year, month, day);
      this.year = year;
      this.month = month;
      this.day = day;
    }
    static today() {
      const now = new Date();
      return new date(now.getFullYear(), now.getMonth() + 1, now.getDate());
    }
    static fromordinal(n) {
      const at = new Date((n - 719163) * DAY_MS);
      return new date(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate());
    }
    static fromisoformat(text) {
      const found = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(text);
      if (!found) throw new ValueError(`Invalid isoformat string: '${text}'`);
      return new date(Number(found[1]), Number(found[2]), Number(found[3]));
    }
    toordinal() {
      return utcDay(this.year, this.month, this.day) + 719163;
    }
    weekday() {
      return (((utcDay(this.year, this.month, this.day) + 3) % 7) + 7) % 7;
    }
    isoweekday() {
      return this.weekday() + 1;
    }
    isoformat() {
      return `${pad(this.year, 4)}-${pad(this.month)}-${pad(this.day)}`;
    }
    strftime(spec) {
      return format(this, spec);
    }
    __str__() {
      return this.isoformat();
    }
    __repr__() {
      return `datetime.date(${this.year}, ${this.month}, ${this.day})`;
    }
    __add__(delta) {
      return date.fromordinal(this.toordinal() + delta.days);
    }
    __radd__(delta) {
      return this.__add__(delta);
    }
    __sub__(other) {
      if (other instanceof timedelta) return date.fromordinal(this.toordinal() - other.days);
      return new timedelta(this.toordinal() - other.toordinal());
    }
    __eq__(other) {
      return other instanceof date && other.toordinal() === this.toordinal();
    }
    __lt__(other) {
      return this.toordinal() < other.toordinal();
    }
    __hashkey__() {
      return `d:${this.toordinal()}`;
    }
  },
);

const localZone = (ms) => {
  const offset = -new Date(ms).getTimezoneOffset();
  const part = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName');
  return new timezone(new timedelta(0, offset * 60), part?.value ?? '');
};

export const datetime = cls(
  class datetime {
    constructor(...args) {
      const named = takeKw(args) ?? {};
      const names = ['year', 'month', 'day', 'hour', 'minute', 'second', 'microsecond', 'tzinfo'];
      const values = names.map((name, i) => args[i] ?? named[name] ?? (name === 'tzinfo' ? null : 0));
      validDay(values[0], values[1], values[2]);
      if (values[3] > 23 || values[4] > 59 || values[5] > 59 || values[3] < 0 || values[4] < 0 || values[5] < 0) throw new ValueError('time is out of range');
      names.forEach((name, i) => (this[name] = values[i]));
    }
    static fields(ms, zone) {
      const shifted = zone ? new Date(ms + zone.offset.total_seconds() * 1000) : new Date(ms);
      const get = (name) => shifted[`get${zone ? 'UTC' : ''}${name}`]();
      return new datetime(get('FullYear'), get('Month') + 1, get('Date'), get('Hours'), get('Minutes'), get('Seconds'), get('Milliseconds') * 1000, zone);
    }
    static now(tz = null) {
      return datetime.fields(Date.now(), tz);
    }
    static utcnow() {
      const at = datetime.fields(Date.now(), timezone.utc);
      at.tzinfo = null;
      return at;
    }
    static today() {
      return datetime.fields(Date.now(), null);
    }
    static fromtimestamp(seconds, tz = null) {
      return datetime.fields(seconds * 1000, tz);
    }
    static fromisoformat(text) {
      const found = /^(\d{4})-(\d{2})-(\d{2})(?:.(\d{2})(?::(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?(Z|([+-])(\d{2}):?(\d{2})(?::?\d{2})?)?)?$/.exec(text);
      if (!found) throw new ValueError(`Invalid isoformat string: '${text}'`);
      let zone = null;
      if (found[8] === 'Z') zone = timezone.utc;
      else if (found[8]) zone = new timezone(new timedelta(0, (found[9] === '-' ? -1 : 1) * (Number(found[10]) * 3600 + Number(found[11]) * 60)));
      return new datetime(Number(found[1]), Number(found[2]), Number(found[3]), Number(found[4] ?? 0), Number(found[5] ?? 0), Number(found[6] ?? 0), Number((found[7] ?? '').padEnd(6, '0').slice(0, 6)), zone);
    }
    static combine(day, time) {
      return new datetime(day.year, day.month, day.day, time?.hour ?? 0, time?.minute ?? 0, time?.second ?? 0, time?.microsecond ?? 0);
    }
    static strptime(text) {
      throw new TypeError(`strptime is not supported: ${text}`);
    }
    milliseconds() {
      if (this.tzinfo) return utcDay(this.year, this.month, this.day) * DAY_MS + this.hour * 3600000 + this.minute * 60000 + this.second * 1000 + this.microsecond / 1000 - this.tzinfo.offset.total_seconds() * 1000;
      const at = new Date(2000, this.month - 1, this.day, this.hour, this.minute, this.second, Math.floor(this.microsecond / 1000));
      at.setFullYear(this.year, this.month - 1, this.day);
      return at.getTime() + (this.microsecond % 1000) / 1000;
    }
    timestamp() {
      return this.milliseconds() / 1000;
    }
    astimezone(tz = null) {
      const ms = this.milliseconds();
      return datetime.fields(Math.floor(ms), tz ?? localZone(ms));
    }
    utcoffset() {
      return this.tzinfo ? this.tzinfo.offset : null;
    }
    tzname() {
      return this.tzinfo ? this.tzinfo.tzname() : null;
    }
    weekday() {
      return new date(this.year, this.month, this.day).weekday();
    }
    isoweekday() {
      return this.weekday() + 1;
    }
    date() {
      return new date(this.year, this.month, this.day);
    }
    time() {
      return tup(this.hour, this.minute, this.second, this.microsecond);
    }
    replace(...args) {
      const named = takeKw(args) ?? {};
      const names = ['year', 'month', 'day', 'hour', 'minute', 'second', 'microsecond', 'tzinfo'];
      return new datetime(...names.map((name, i) => args[i] ?? (name in named ? named[name] : this[name])));
    }
    strftime(spec) {
      return format(this, spec);
    }
    isoformat(...args) {
      const named = takeKw(args) ?? {};
      const sep = args[0] ?? named.sep ?? 'T';
      const spec = args[1] ?? named.timespec ?? 'auto';
      const fraction = spec === 'microseconds' || (spec === 'auto' && this.microsecond) ? `.${pad(this.microsecond, 6)}` : spec === 'milliseconds' ? `.${pad(Math.floor(this.microsecond / 1000), 3)}` : '';
      const clock = spec === 'hours' ? pad(this.hour) : spec === 'minutes' ? `${pad(this.hour)}:${pad(this.minute)}` : `${pad(this.hour)}:${pad(this.minute)}:${pad(this.second)}`;
      let zone = '';
      if (this.tzinfo) {
        const minutes = this.tzinfo.offset.total_seconds() / 60;
        zone = `${minutes < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
      }
      return `${pad(this.year, 4)}-${pad(this.month)}-${pad(this.day)}${sep}${clock}${fraction}${zone}`;
    }
    __str__() {
      return this.isoformat(' ');
    }
    __add__(delta) {
      const base = utcDay(this.year, this.month, this.day) * DAY_MS * 1000 + ((this.hour * 3600 + this.minute * 60 + this.second) * MICRO + this.microsecond) + delta.us;
      const at = new Date(Math.floor(base / 1000));
      return new datetime(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate(), at.getUTCHours(), at.getUTCMinutes(), at.getUTCSeconds(), at.getUTCMilliseconds() * 1000 + (((base % 1000) + 1000) % 1000), this.tzinfo);
    }
    __radd__(delta) {
      return this.__add__(delta);
    }
    __sub__(other) {
      if (other instanceof timedelta) return this.__add__(other.__neg__());
      return new timedelta(0, 0, Math.round((this.milliseconds() - other.milliseconds()) * 1000));
    }
    __eq__(other) {
      return other instanceof datetime && other.milliseconds() === this.milliseconds();
    }
    __lt__(other) {
      return this.milliseconds() < other.milliseconds();
    }
    __hashkey__() {
      return `dt:${this.milliseconds()}`;
    }
  },
);
export const UTC = timezone.utc;

const FIELDS = ['year', 'month', 'day', 'hour', 'minute', 'second'];
const MINUTE = 60000;

const OFFSET_ZONE = /^(?:[A-Za-z]{3,}|<[-+\w]+>)([-+]?)(\d{1,2})$/;

const hostZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const zoneOf = (env) => {
  const given = typeof env?.get === 'function' ? env.get('TZ') : env?.TZ;
  if (given === undefined || given === null) return hostZone();
  const zone = given.replace(/^:/, '');
  if (!zone) return 'UTC';
  const offset = OFFSET_ZONE.exec(zone);
  if (offset) return Number(offset[2]) ? `Etc/GMT${offset[1] || '+'}${Number(offset[2])}` : 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
};

const offsets = (zone) => {
  if (zone === 'UTC') return () => 0;
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', era: 'short', ...Object.fromEntries(FIELDS.map((name) => [name, 'numeric'])) });
  return (ms) => {
    if (Number.isNaN(ms)) return NaN;
    const parts = Object.fromEntries(format.formatToParts(ms).map(({ type, value }) => [type, value]));
    const [year, month, ...rest] = FIELDS.map((name) => Number(parts[name]));
    const wall = new Date(0);
    wall.setUTCFullYear(parts.era.startsWith('B') ? 1 - year : year, month - 1, rest[0]);
    wall.setUTCHours(...rest.slice(1), 0);
    return Math.round((wall.getTime() - Math.floor(ms / 1000) * 1000) / MINUTE);
  };
};

export const zonedDate = (zone) => {
  const offsetAt = offsets(zone);
  const instant = (year, month = 0, day = 1, hour = 0, minute = 0, second = 0, ms = 0) => {
    const wall = Date.UTC(year, month, day, hour, minute, second, ms);
    const guess = wall - offsetAt(wall) * MINUTE;
    return wall - offsetAt(guess) * MINUTE;
  };
  return class ZonedDate extends Date {
    constructor(...given) {
      super(...(given.length > 1 ? [instant(...given)] : given));
    }

    #wall() {
      return new Date(this.getTime() + offsetAt(this.getTime()) * MINUTE);
    }

    getTimezoneOffset() {
      return -offsetAt(this.getTime()) || 0;
    }

    getSeconds() {
      return this.#wall().getUTCSeconds();
    }

    getMinutes() {
      return this.#wall().getUTCMinutes();
    }

    getHours() {
      return this.#wall().getUTCHours();
    }

    getDate() {
      return this.#wall().getUTCDate();
    }

    getDay() {
      return this.#wall().getUTCDay();
    }

    getMonth() {
      return this.#wall().getUTCMonth();
    }

    getFullYear() {
      return this.#wall().getUTCFullYear();
    }

    getYear() {
      return this.getFullYear() - 1900;
    }
  };
};

const clocks = new Map();

export const clockOf = (env) => {
  const zone = zoneOf(env);
  if (zone === hostZone()) return Date;
  if (!clocks.has(zone)) clocks.set(zone, zonedDate(zone));
  return clocks.get(zone);
};

export const zoneNames = (zone) => {
  const offsetAt = offsets(zone);
  const year = new Date().getUTCFullYear();
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' });
  return [0, 6]
    .map((month) => Date.UTC(year, month, 1))
    .sort((one, two) => offsetAt(one) - offsetAt(two))
    .map((ms) => format.formatToParts(ms).find(({ type }) => type === 'timeZoneName').value);
};

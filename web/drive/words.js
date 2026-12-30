const UNITS = ['bytes', 'KB', 'MB', 'GB', 'TB'];

export const sizeOf = (bytes) => {
  const step = Math.min(UNITS.length - 1, Math.max(0, Math.floor(Math.log2(Math.max(bytes, 1)) / 10)));
  const value = bytes / 1024 ** step;
  return `${step === 0 || value >= 100 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')} ${UNITS[step]}`;
};

export const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

export const lasting = (ms) => {
  const minutes = ms / 60_000;
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return `about ${count(Math.round(minutes), 'minute')}`;
  return `about ${count(Math.round(minutes / 60), 'hour')}`;
};

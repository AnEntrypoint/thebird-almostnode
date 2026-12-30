const UNITS = ['K', 'M', 'G', 'T'];

const human = (kilobytes) => {
  let value = kilobytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)}${UNITS[unit]}`;
};

export const dfCommand = async (argv, storage = globalThis.navigator?.storage) => {
  const unknown = argv.find((arg) => arg.startsWith('-') && !/^-[hkTP]+$/.test(arg));
  if (unknown) return { stdout: '', stderr: 'usage: df [-h] [-k] [path]\n', exitCode: 2 };
  if (!storage?.estimate) return { stdout: '', stderr: 'df: this browser does not report its storage quota\n', exitCode: 1 };
  const { usage = 0, quota = 0 } = await storage.estimate();
  const readable = argv.some((arg) => /^-[a-zA-Z]*h/.test(arg));
  const size = (bytes) => (readable ? human(bytes / 1024) : String(Math.round(bytes / 1024)));
  const row = ['browser', size(quota), size(usage), size(Math.max(0, quota - usage)), `${quota ? Math.ceil((usage / quota) * 100) : 0}%`, '/'];
  const head = ['Filesystem', readable ? 'Size' : '1K-blocks', 'Used', 'Available', 'Use%', 'Mounted on'];
  const widths = head.map((name, at) => Math.max(name.length, row[at].length));
  const line = (cells) => cells.map((cell, at) => (at === 0 || at === 5 ? cell.padEnd(widths[at]) : cell.padStart(widths[at]))).join(' ').trimEnd();
  return { stdout: `${line(head)}\n${line(row)}\n`, stderr: '', exitCode: 0 };
};

export const KEY_TOKEN = /\x1b\[[0-9;]*[ -/]*[@-~]|\x1bO[A-Za-z]|[\s\S]/gu;
const PROGRAM_TOKEN = /\x1b\[[0-9;]*[ -/]*[@-~]|\x1bO[A-Za-z]|\x1b[^\x1b\[O]|[\s\S]/gu;

export const ESCAPE_KEYS = {
  '\x1b[A': 'up', '\x1bOA': 'up', '\x1b[B': 'down', '\x1bOB': 'down',
  '\x1b[C': 'right', '\x1bOC': 'right', '\x1b[D': 'left', '\x1bOD': 'left',
  '\x1b[H': 'home', '\x1bOH': 'home', '\x1b[1~': 'home', '\x1b[F': 'end', '\x1bOF': 'end', '\x1b[4~': 'end',
  '\x1b[3~': 'delete',
};

const PROGRAM_KEYS = {
  ...ESCAPE_KEYS,
  '\x1b[5~': 'pageup', '\x1b[6~': 'pagedown', '\x1b[200~': 'paste-start', '\x1b[201~': 'paste-end',
  '\r': 'enter', '\n': 'enter', '\t': 'tab', '\x7f': 'backspace', '\b': 'backspace', '\x1b': 'escape',
};

const programKey = (token) => {
  const named = PROGRAM_KEYS[token];
  if (named) return { key: named, char: token };
  const code = token.charCodeAt(0);
  if (token.length === 2 && code === 27) return { key: `alt-${token[1].toLowerCase()}`, char: token };
  if (code === 27) return null;
  if (code < 32) return { key: `ctrl-${String.fromCharCode(code + 64).toLowerCase()}`, char: token };
  return { key: 'char', char: token };
};

export const programKeys = (data) => (data.replace(/\r\n/g, '\r').match(PROGRAM_TOKEN) ?? []).map(programKey).filter(Boolean);

const WIDE_RANGES = [[0x1100, 0x115f], [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xa000, 0xa4cf], [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe30, 0xfe4f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x1f300, 0x1f64f], [0x1f680, 0x1f6ff], [0x1f900, 0x1f9ff], [0x1fa70, 0x1faff], [0x20000, 0x3fffd]];
const ZERO_WIDTH_RANGES = [[0x0300, 0x036f], [0x200b, 0x200f], [0xfe00, 0xfe0f], [0x20d0, 0x20ff]];
const inRanges = (code, ranges) => ranges.some(([from, to]) => code >= from && code <= to);

export const cellWidth = (char) => {
  const code = char.codePointAt(0);
  if (code < 0x20 || code === 0x7f || inRanges(code, ZERO_WIDTH_RANGES)) return 0;
  return inRanges(code, WIDE_RANGES) ? 2 : 1;
};

export const textWidth = (text) => [...text].reduce((sum, char) => sum + cellWidth(char), 0);

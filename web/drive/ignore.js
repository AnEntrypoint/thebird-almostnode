import { posix } from 'gm-lib';
import { existsSync, readFileSync } from './disk.js';

const { join } = posix;
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const PIECE = /\*\*\/|\/\*\*$|\*\*|\*|\?|\[!?\]?[^\]]*\]|\\.|[^]/g;
const PIECES = { '**/': '(?:.*/)?', '/**': '/.*', '**': '.*', '*': '[^/]*', '?': '[^/]' };

const pieceOf = (piece) => {
  if (Object.hasOwn(PIECES, piece)) return PIECES[piece];
  if (piece.length > 1 && piece[0] === '[') return `[${piece[1] === '!' ? '^' : ''}${piece.slice(piece[1] === '!' ? 2 : 1, -1).replaceAll('\\', '\\\\')}]`;
  return literal(piece.length > 1 ? piece.slice(1) : piece);
};

const ruleOf = (line, base) => {
  let pattern = line.replace(/(?<!\\)\s+$/, '');
  if (!pattern || pattern.startsWith('#')) return null;
  const negated = pattern.startsWith('!');
  if (negated) pattern = pattern.slice(1);
  const folders = pattern.endsWith('/');
  if (folders) pattern = pattern.slice(0, -1);
  const anchored = pattern.includes('/');
  const body = pattern.replace(/^\//, '').replace(PIECE, pieceOf);
  return { base, negated, folders, match: new RegExp(`^${anchored ? '' : '(?:.*/)?'}${body}$`) };
};

const rulesIn = (file, base) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').map((line) => ruleOf(line, base)).filter(Boolean) : []);

const trackedIn = (file) => {
  const tracked = new Set();
  if (!existsSync(file)) return tracked;
  const bytes = readFileSync(file);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint32(4);
  if (bytes.toString('latin1', 0, 4) !== 'DIRC' || version > 3) return null;
  let at = 12;
  for (let left = view.getUint32(8); left > 0; left -= 1) {
    const head = version === 3 && view.getUint16(at + 60) & 0x4000 ? 64 : 62;
    const end = bytes.indexOf(0, at + head);
    const path = bytes.toString('utf8', at + head, end);
    tracked.add(path);
    for (let cut = path.lastIndexOf('/'); cut > 0; cut = path.lastIndexOf('/', cut - 1)) tracked.add(path.slice(0, cut + 1));
    at += (end - at + 8) & ~7;
  }
  return tracked;
};

export const ignoreRules = (top) => {
  const tracked = trackedIn(join(top, '.git/index'));
  const excluded = rulesIn(join(top, '.git/info/exclude'), '');
  const held = new Map();
  const under = (base) => {
    if (!held.has(base)) held.set(base, rulesIn(join(top, base, '.gitignore'), base));
    return held.get(base);
  };
  const matched = (parts, folder) => {
    const path = parts.join('/');
    let ignored = false;
    for (const rules of [excluded, ...parts.map((_, at) => under(parts.slice(0, at).join('/')))]) {
      for (const { base, negated, folders, match } of rules) if ((folder || !folders) && match.test(base ? path.slice(base.length + 1) : path)) ignored = !negated;
    }
    return ignored;
  };
  return (path, folder) => {
    if (tracked === null || tracked.has(folder ? `${path}/` : path)) return false;
    const parts = path.split('/');
    return parts.some((_, at) => matched(parts.slice(0, at + 1), folder || at + 1 < parts.length));
  };
};

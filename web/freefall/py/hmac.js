import { ValueError } from './core.js';
import { digest256, hexOf, sha256 } from './hashlib.js';

const join = (a, b) => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};
export const compare_digest = (a, b) => {
  const left = typeof a === 'string' ? new TextEncoder().encode(a) : a;
  const right = typeof b === 'string' ? new TextEncoder().encode(b) : b;
  let diff = left.length ^ right.length;
  for (let i = 0; i < right.length; i++) diff |= (left[i % (left.length || 1)] ?? 0) ^ right[i];
  return diff === 0;
};
const create = (key, message = null, digestmod = sha256) => {
  if (digestmod !== sha256 && digestmod !== 'sha256') throw new ValueError('only sha256 is supported');
  let block = key.length > 64 ? digest256(key) : key;
  block = join(block, new Uint8Array(64 - block.length));
  const inner = sha256(block.map((b) => b ^ 0x36));
  if (message !== null) inner.update(message);
  const digest = () => digest256(join(block.map((b) => b ^ 0x5c), inner.digest()));
  return { update: (data) => inner.update(data), digest, hexdigest: () => hexOf(digest()) };
};
export { create as new };

import { ValueError } from './core.js';

export { compare_digest } from './hmac.js';
const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
export const token_bytes = (n = 32) => bytes(n);
export const token_hex = (n = 32) => [...bytes(n ?? 32)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const token_urlsafe = (n = 32) => btoa(String.fromCharCode(...bytes(n ?? 32))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
export const randbelow = (n) => {
  if (n <= 0) throw new ValueError('Upper bound must be positive.');
  const bound = BigInt(n);
  const bits = (bound - 1n).toString(2).length;
  const mask = (1n << BigInt(bits)) - 1n;
  for (;;) {
    let value = 0n;
    for (const byte of bytes(Math.ceil(bits / 8))) value = (value << 8n) | BigInt(byte);
    value &= mask;
    if (value < bound) return Number(value);
  }
};

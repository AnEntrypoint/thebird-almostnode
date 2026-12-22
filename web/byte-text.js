export const decodeBytes = (bytes) => {
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    const within = (at, low, high) => bytes[at] >= low && bytes[at] <= high;
    const sequenceAt = (at) => {
      const lead = bytes[at];
      if (lead < 0x80) return 1;
      if (lead >= 0xc2 && lead <= 0xdf) return within(at + 1, 0x80, 0xbf) ? 2 : 0;
      if (lead >= 0xe0 && lead <= 0xef) return within(at + 1, lead === 0xe0 ? 0xa0 : 0x80, lead === 0xed ? 0x9f : 0xbf) && within(at + 2, 0x80, 0xbf) ? 3 : 0;
      if (lead >= 0xf0 && lead <= 0xf4) return within(at + 1, lead === 0xf0 ? 0x90 : 0x80, lead === 0xf4 ? 0x8f : 0xbf) && within(at + 2, 0x80, 0xbf) && within(at + 3, 0x80, 0xbf) ? 4 : 0;
      return 0;
    };
    const parts = [];
    let start = 0;
    let at = 0;
    while (at < bytes.length) {
      const size = sequenceAt(at);
      if (size) {
        at += size;
        continue;
      }
      if (at > start) parts.push(decoder.decode(bytes.subarray(start, at)));
      parts.push(String.fromCharCode(0xdc00 + bytes[at]));
      at++;
      start = at;
    }
    if (at > start) parts.push(decoder.decode(bytes.subarray(start, at)));
    return parts.join('');
  }
};

export const encodeText = (text) => {
  const encoder = new TextEncoder();
  if (text.isWellFormed()) return encoder.encode(text);
  const parts = text.split(/([\udc80-\udcff]+)/u).map((part, at) => (at % 2 ? Uint8Array.from(part, (char) => char.charCodeAt(0) - 0xdc00) : encoder.encode(part)));
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
};

export const wholeText = (text) => (text.isWellFormed() ? text : decodeBytes(encodeText(text)));

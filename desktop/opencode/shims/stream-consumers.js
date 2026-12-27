const bytes = async (stream) => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk);
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
};
export const arrayBuffer = async (stream) => (await bytes(stream)).buffer;
export const buffer = async (stream) => globalThis.Buffer.from(await bytes(stream));
export const text = async (stream) => new TextDecoder().decode(await bytes(stream));
export const json = async (stream) => JSON.parse(await text(stream));
export const blob = async (stream) => new Blob([await bytes(stream)]);
export default { arrayBuffer, buffer, text, json, blob };

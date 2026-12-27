import { ZSTDDecoder } from 'zstddec';

const decoder = new ZSTDDecoder();
const ready = decoder.init();

onmessage = async ({ data: { url, size, packed, frame, frames } }) => {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    await ready;
    const compressed = new Uint8Array(packed);
    const bytes = new Uint8Array(size);
    let loaded = 0;
    let decoded = 0;
    let number = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      compressed.set(value, loaded);
      loaded += value.length;
      postMessage({ loaded: value.length });
      for (; number < frames.length && decoded + frames[number] <= loaded; decoded += frames[number++]) {
        bytes.set(decoder.decode(compressed.subarray(decoded, decoded + frames[number]), Math.min(frame, size - number * frame)), number * frame);
      }
    }
    if (number !== frames.length) throw new Error(`${url} ended at ${loaded} of ${packed} bytes`);
    postMessage({ bytes }, [bytes.buffer]);
  } catch (error) {
    postMessage({ error: error.message });
  }
};

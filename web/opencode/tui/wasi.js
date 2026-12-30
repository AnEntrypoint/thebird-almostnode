const NOSYS = 52;
const BADF = 8;
const decoder = new TextDecoder();

export const wasiImports = (module, memory) => {
  const view = () => new DataView(memory().buffer);
  const calls = {
    fd_prestat_get: () => BADF,
    fd_close: () => 0,
    clock_res_get: (id, out) => (view().setBigUint64(out, 1000n, true), 0),
    clock_time_get: (id, precision, out) => {
      const millis = id === 0 ? Date.now() : performance.now();
      view().setBigUint64(out, BigInt(Math.round(millis * 1e6)), true);
      return 0;
    },
    random_get: (pointer, length) => {
      for (let done = 0; done < length; done += 65536) {
        crypto.getRandomValues(new Uint8Array(memory().buffer, pointer + done, Math.min(65536, length - done)));
      }
      return 0;
    },
    fd_write: (fd, vectors, count, written) => {
      let total = 0;
      let text = '';
      for (let index = 0; index < count; index += 1) {
        const address = view().getUint32(vectors + index * 8, true);
        const length = view().getUint32(vectors + index * 8 + 4, true);
        text += decoder.decode(new Uint8Array(memory().buffer, address, length).slice(), { stream: true });
        total += length;
      }
      if (fd !== 1 && fd !== 2) return BADF;
      console.warn(`[opentui] ${text}`);
      view().setUint32(written, total, true);
      return 0;
    },
    proc_exit: (code) => {
      throw new Error(`OpenTUI stopped with code ${code}`);
    },
  };
  const imports = {};
  for (const { module: space, name, kind } of WebAssembly.Module.imports(module)) {
    if (kind !== 'function') continue;
    (imports[space] ??= {})[name] = space === 'env' ? () => -1 : (calls[name] ?? (() => NOSYS));
  }
  return imports;
};

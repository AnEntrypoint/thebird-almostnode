const DECODER_ENCODINGS = { utf8: "utf8", ucs2: "utf16le", utf16le: "utf16le", latin1: "latin1", binary: "latin1", base64: "base64", base64url: "base64url", hex: "hex", ascii: "ascii" };
class StringDecoder {
  encoding;
  #decoder;
  #pending = new Uint8Array(0);
  constructor(encoding = "utf8") {
    this.encoding = DECODER_ENCODINGS[String(encoding ?? "utf8").toLowerCase().replace("-", "")];
    if (!this.encoding) {
      const error = new TypeError(`Unknown encoding: ${encoding}`);
      error.code = "ERR_UNKNOWN_ENCODING";
      throw error;
    }
    this.#decoder = this.encoding === "utf8" || this.encoding === "utf16le" ? new TextDecoder(this.encoding === "utf8" ? "utf-8" : "utf-16le", { ignoreBOM: true }) : null;
  }
  write(buffer) {
    if (typeof buffer === "string") return buffer;
    const bytes = new Uint8Array(buffer.buffer ?? buffer, buffer.byteOffset ?? 0, buffer.byteLength);
    if (this.#decoder) return this.#decoder.decode(bytes, { stream: true });
    if (this.encoding === "base64" || this.encoding === "base64url") {
      const all = new Uint8Array(this.#pending.length + bytes.length);
      all.set(this.#pending);
      all.set(bytes, this.#pending.length);
      const whole = all.length - all.length % 3;
      this.#pending = all.slice(whole);
      return globalThis.Buffer.from(all.subarray(0, whole)).toString(this.encoding);
    }
    return globalThis.Buffer.from(bytes).toString(this.encoding);
  }
  end(buffer) {
    let text = buffer ? this.write(buffer) : "";
    if (this.#decoder) text += this.#decoder.decode();
    else if (this.#pending.length > 0) {
      text += globalThis.Buffer.from(this.#pending).toString(this.encoding);
      this.#pending = new Uint8Array(0);
    }
    return text;
  }
}

export { StringDecoder };

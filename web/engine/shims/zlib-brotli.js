import { readAsset, readAssetSync } from '../../sync-asset.js';
import { CompressStream, DecompressStream, startSync } from '../../vendor/brotli-codec/codec.js';
import { constants } from './zlib-constants.js';

const { BROTLI_DECODE, BROTLI_OPERATION_FINISH, BROTLI_OPERATION_PROCESS, BROTLI_PARAM_QUALITY, BROTLI_DEFAULT_QUALITY, Z_BUF_ERROR } = constants;
const WASM_URL = new URL('../../vendor/brotli-codec/brotli.wasm', import.meta.url);
const UNSET = 0xffffffff;
const ENDED = 1;
const WANTS_ROOM = 3;
const ROOM = 65536;
const EMPTY = new Uint8Array(0);

const DECODER_ERRORS = {
  1: 'FORMAT_EXUBERANT_NIBBLE',
  2: 'FORMAT_RESERVED',
  3: 'FORMAT_EXUBERANT_META_NIBBLE',
  4: 'FORMAT_SIMPLE_HUFFMAN_ALPHABET',
  5: 'FORMAT_SIMPLE_HUFFMAN_SAME',
  6: 'FORMAT_CL_SPACE',
  7: 'FORMAT_HUFFMAN_SPACE',
  8: 'FORMAT_CONTEXT_MAP_REPEAT',
  9: 'FORMAT_BLOCK_LENGTH_1',
  10: 'FORMAT_BLOCK_LENGTH_2',
  11: 'FORMAT_TRANSFORM',
  12: 'FORMAT_DICTIONARY',
  13: 'FORMAT_WINDOW_BITS',
  14: 'FORMAT_PADDING_1',
  15: 'FORMAT_PADDING_2',
  16: 'FORMAT_DISTANCE',
};

let started = false;
let starting = null;

const start = (bytes) => {
  if (started) return;
  startSync(new WebAssembly.Module(bytes));
  started = true;
};

const readySync = () => {
  if (!started) start(readAssetSync(WASM_URL));
};

const ready = async () => {
  if (started) return;
  starting ??= readAsset(WASM_URL).then(start);
  try {
    await starting;
  } finally {
    starting = null;
  }
};

export class BrotliHandle {
  constructor(mode, params, writeState, done) {
    this.mode = mode;
    this.quality = params[BROTLI_PARAM_QUALITY] === UNSET ? BROTLI_DEFAULT_QUALITY : params[BROTLI_PARAM_QUALITY];
    this.writeState = writeState;
    this.done = done;
    this.reset();
  }

  reset() {
    this.stream?.free();
    this.stream = null;
    this.made = EMPTY;
    this.ended = false;
    this.failure = null;
  }

  prepare() {
    return started ? null : ready();
  }

  prepareSync() {
    readySync();
  }

  close() {
    this.reset();
  }

  keep(piece) {
    if (piece.length === 0) return;
    if (this.made.length === 0) this.made = piece;
    else {
      const joined = new Uint8Array(this.made.length + piece.length);
      joined.set(this.made);
      joined.set(piece, this.made.length);
      this.made = joined;
    }
  }

  step(input) {
    const result = this.mode === BROTLI_DECODE ? this.stream.decompress(input, ROOM) : this.stream.compress(input, ROOM);
    const taken = { code: result.code, used: result.input_offset };
    this.keep(result.buf);
    result.free();
    return taken;
  }

  encode(input, finishing) {
    this.stream ??= new CompressStream(this.quality);
    let rest = input;
    while (rest.length > 0) rest = rest.subarray(this.step(rest).used);
    while (finishing && !this.ended) this.ended = this.step(undefined).code === ENDED;
    return 0;
  }

  decode(input) {
    if (this.ended) return input.length;
    this.stream ??= new DecompressStream();
    let rest = input;
    try {
      for (;;) {
        const { code, used } = this.step(rest);
        rest = rest.subarray(used);
        if (code === ENDED) this.ended = true;
        if (code !== WANTS_ROOM) return rest.length;
      }
    } catch (error) {
      const code = Math.abs(Number(/-\d+/.exec(`${error?.message ?? error}`)?.[0] ?? 0));
      const name = DECODER_ERRORS[code];
      this.failure = { message: 'Decompression failed', errno: name ? -code : -2, code: `ERR__ERROR_${name ?? 'FORMAT_RESERVED'}` };
      return rest.length;
    }
  }

  run(flush, input, inOff, inLen, output, outOff, outLen) {
    let left = 0;
    if (inLen > 0 || this.made.length === 0) {
      const given = input.subarray(inOff, inOff + inLen);
      if (this.mode !== BROTLI_DECODE) left = this.encode(given, flush === BROTLI_OPERATION_FINISH);
      else if (inLen > 0) left = this.decode(given);
    }
    if (this.failure) return this.failure;
    const size = Math.min(this.made.length, outLen);
    output.set(this.made.subarray(0, size), outOff);
    this.made = this.made.subarray(size);
    this.writeState[0] = outLen - size;
    this.writeState[1] = left;
    if (this.mode === BROTLI_DECODE && flush !== BROTLI_OPERATION_PROCESS && !this.ended && size < outLen) return { message: 'unexpected end of file', errno: Z_BUF_ERROR, code: 'Z_BUF_ERROR' };
    return null;
  }
}

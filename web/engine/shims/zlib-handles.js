import { zlibDeflate, zlibInflate, zlibCrc32, ZStream } from '../../vendor/engine-deps/deps.js';
import { constants } from './zlib-constants.js';

const { Z_NO_FLUSH, Z_BLOCK, Z_FINISH, Z_OK, Z_STREAM_END, Z_NEED_DICT, Z_DATA_ERROR, Z_BUF_ERROR, Z_DEFAULT_COMPRESSION, DEFLATE, INFLATE, GZIP, GUNZIP, DEFLATERAW, INFLATERAW, UNZIP } = constants;
const Z_DEFLATED = 8;
const GZIP_FIRST = 0x1f;
const GZIP_SECOND = 0x8b;
const TUNING = [[0, 0, 0, 0], [4, 4, 8, 4], [4, 5, 16, 8], [4, 6, 32, 32], [4, 4, 16, 16], [8, 16, 32, 32], [8, 16, 128, 128], [8, 32, 128, 256], [32, 128, 258, 1024], [32, 258, 258, 4096]];
const NAMES = { [Z_NEED_DICT]: 'Z_NEED_DICT', [constants.Z_ERRNO]: 'Z_ERRNO', [constants.Z_STREAM_ERROR]: 'Z_STREAM_ERROR', [Z_DATA_ERROR]: 'Z_DATA_ERROR', [constants.Z_MEM_ERROR]: 'Z_MEM_ERROR', [Z_BUF_ERROR]: 'Z_BUF_ERROR', [constants.Z_VERSION_ERROR]: 'Z_VERSION_ERROR' };

const COMPRESSORS = new Set([DEFLATE, GZIP, DEFLATERAW]);

export const crc32Of = (bytes, value) => zlibCrc32(value, bytes, bytes.length, 0) >>> 0;

export class ZlibHandle {
  constructor(mode, { windowBits, level, memLevel, strategy, dictionary }, writeState, done) {
    this.mode = mode;
    this.windowBits = mode === GZIP || mode === GUNZIP ? windowBits + 16 : mode === UNZIP ? windowBits + 32 : mode === DEFLATERAW || mode === INFLATERAW ? -windowBits : windowBits;
    this.level = level;
    this.memLevel = memLevel;
    this.strategy = strategy;
    this.dictionary = dictionary;
    this.writeState = writeState;
    this.done = done;
    this.reset();
  }

  reset() {
    this.active = this.mode;
    this.magic = 0;
    this.error = Z_OK;
    this.stream = new ZStream();
    if (COMPRESSORS.has(this.mode)) this.error = zlibDeflate.deflateInit2(this.stream, this.level, Z_DEFLATED, this.windowBits, this.memLevel, this.strategy);
    else this.error = zlibInflate.inflateInit2(this.stream, this.windowBits);
    if (this.dictionary && this.error === Z_OK) {
      if (this.mode === DEFLATE || this.mode === DEFLATERAW) this.error = zlibDeflate.deflateSetDictionary(this.stream, this.dictionary);
      else if (this.mode === INFLATERAW) this.error = zlibInflate.inflateSetDictionary(this.stream, this.dictionary);
    }
  }

  prepare() {
    return null;
  }

  prepareSync() {}

  close() {
    this.stream = null;
  }

  params(level, strategy) {
    this.level = level;
    this.strategy = strategy;
    if (!COMPRESSORS.has(this.mode)) return;
    const { state } = this.stream;
    const next = level === Z_DEFAULT_COMPRESSION ? 6 : level;
    if (state.level !== next) {
      if (state.level === 0 && state.matches !== 0) {
        state.head.fill(0);
        state.matches = 0;
      }
      [state.good_match, state.max_lazy_match, state.nice_match, state.max_chain_length] = TUNING[next];
      state.level = next;
    }
    state.strategy = strategy;
  }

  sniff() {
    const { stream } = this;
    if (stream.avail_in === 0) return false;
    const first = stream.input[stream.next_in];
    if (this.magic === 0) {
      if (first !== GZIP_FIRST) {
        this.active = INFLATE;
        return true;
      }
      this.magic = 1;
      if (stream.avail_in === 1) return true;
      this.active = stream.input[stream.next_in + 1] === GZIP_SECOND ? GUNZIP : INFLATE;
      return true;
    }
    this.active = first === GZIP_SECOND ? GUNZIP : INFLATE;
    return true;
  }

  inflate(flush) {
    const { stream } = this;
    if (this.active === UNZIP) this.sniff();
    this.error = zlibInflate.inflate(stream, flush);
    if (this.active !== INFLATERAW && this.error === Z_NEED_DICT && this.dictionary) {
      this.error = zlibInflate.inflateSetDictionary(stream, this.dictionary);
      if (this.error === Z_OK) this.error = zlibInflate.inflate(stream, flush);
      else if (this.error === Z_DATA_ERROR) this.error = Z_NEED_DICT;
    }
    while (stream.avail_in > 0 && this.active === GUNZIP && this.error === Z_STREAM_END && stream.input[stream.next_in] !== 0) {
      zlibInflate.inflateReset(stream);
      this.error = zlibInflate.inflate(stream, flush);
    }
  }

  problem(flush) {
    const { error, stream } = this;
    let message;
    if (error === Z_OK || error === Z_BUF_ERROR) {
      if (stream.avail_out === 0 || flush !== Z_FINISH) return null;
      message = 'unexpected end of file';
    } else if (error === Z_STREAM_END) return null;
    else if (error === Z_NEED_DICT) message = this.dictionary ? 'Bad dictionary' : 'Missing dictionary';
    else message = 'Zlib error';
    if (stream.msg && error !== Z_NEED_DICT) message = stream.msg;
    return { message, errno: error === Z_OK ? Z_BUF_ERROR : error, code: NAMES[error === Z_OK ? Z_BUF_ERROR : error] };
  }

  run(flush, input, inOff, inLen, output, outOff, outLen) {
    const { stream } = this;
    stream.input = input;
    stream.next_in = inOff;
    stream.avail_in = inLen;
    stream.output = output;
    stream.next_out = outOff;
    stream.avail_out = outLen;
    if (COMPRESSORS.has(this.mode)) this.error = zlibDeflate.deflate(stream, flush);
    else this.inflate(flush === Z_BLOCK ? Z_NO_FLUSH : flush);
    const problem = this.problem(flush);
    this.writeState[0] = stream.avail_out;
    this.writeState[1] = stream.avail_in;
    return problem;
  }
}

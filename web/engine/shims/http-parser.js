import { HeadError, METHODS, scanRequest, scanResponse, scanTrailers } from './http-head.js';
import { Buffer } from './stream.js';

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const BAD_VALUE = /[^\t\x20-\x7e\x80-\xff]/;
const LINE_END = Buffer.from('\r\n');
const MAX_EXTENSION = 16384;
const [LF, CR] = [10, 13];

export { METHODS };
export const isToken = (text) => typeof text === 'string' && TOKEN.test(text);
export const isHeaderValue = (text) => !BAD_VALUE.test(text);

const parseError = (code, reason, bytesParsed, rawPacket) => Object.assign(new Error(rawPacket ? `Parse Error: ${reason}` : 'Parse Error'), { bytesParsed, code, reason, ...(rawPacket ? { rawPacket } : {}) });

export class MessageParser {
  constructor(kind, handlers, { maxHeaderSize = 16384 } = {}) {
    this.kind = kind;
    this.handlers = handlers;
    this.maxHeaderSize = maxHeaderSize;
    this.rest = Buffer.alloc(0);
    this.at = 0;
    this.state = 'head';
    this.left = 0;
    this.lasting = true;
    this.failed = false;
  }

  feed(bytes) {
    if (this.failed || this.state === 'upgraded') return null;
    const start = this.at + this.rest.length;
    this.rest = this.rest.length === 0 ? bytes : Buffer.concat([this.rest, bytes]);
    try {
      while (this.step());
    } catch (error) {
      if (!(error instanceof HeadError)) throw error;
      this.failed = true;
      return parseError(error.code, error.reason, this.at + error.at - start, bytes);
    }
    return null;
  }

  finish() {
    if (this.failed || this.state === 'upgraded' || this.state === 'closed') return null;
    if (this.state === 'until-close') {
      this.state = 'closed';
      this.handlers.end([]);
      return null;
    }
    if (this.state === 'head' && this.rest.length === 0) return null;
    this.failed = true;
    return parseError('HPE_INVALID_EOF_STATE', 'Invalid EOF state', 0);
  }

  fail(code, reason, at = 0) {
    throw new HeadError(code, reason, at);
  }

  take(count) {
    const taken = this.rest.subarray(0, count);
    this.rest = this.rest.subarray(count);
    this.at += count;
    return taken;
  }

  done(trailers = []) {
    this.state = this.lasting ? 'head' : 'closed';
    this.handlers.end(trailers);
  }

  step() {
    if (this.rest.length === 0) return false;
    if (this.state === 'head') return this.head();
    if (this.state === 'fixed') return this.fixed();
    if (this.state === 'size') return this.size();
    if (this.state === 'chunk') return this.chunk();
    if (this.state === 'chunk-end') return this.chunkEnd();
    if (this.state === 'trailers') return this.trailer();
    if (this.state === 'closed') return this.after();
    if (this.state === 'until-close') this.handlers.body(this.take(this.rest.length));
    return false;
  }

  after() {
    const at = this.rest.findIndex((byte) => byte !== CR && byte !== LF);
    if (at !== -1) this.fail('HPE_CLOSED_CONNECTION', 'Data after `Connection: close`', at + 1);
    this.take(this.rest.length);
    return false;
  }

  head() {
    const request = this.kind === 'request';
    const found = (request ? scanRequest : scanResponse)(this.rest, this.maxHeaderSize);
    if (found === null) return false;
    this.take(found.size);
    const { line, headers, length, encoding } = found;
    const tokens = new Set();
    let upgradeTo = false;
    for (let i = 0; i < headers.length; i += 2) {
      const name = headers[i].toLowerCase();
      if (name === 'connection') for (const token of headers[i + 1].split(',')) tokens.add(token.trim().toLowerCase());
      else if (name === 'upgrade') upgradeTo = true;
    }
    const chunked = encoding !== null && /(?:^|,)\s*chunked\s*$/i.test(encoding);
    const modern = line.major > 1 || (line.major === 1 && line.minor >= 1);
    const { statusCode } = line;
    const asked = upgradeTo && tokens.has('upgrade');
    const upgrade = request ? line.method === 'CONNECT' || asked : statusCode === 101 && asked;
    const bodiless = !request && ((statusCode >= 100 && statusCode < 200) || statusCode === 204 || statusCode === 304);
    const untilClose = !request && !bodiless && length === null && !chunked;
    const keepAlive = (modern ? !tokens.has('close') : tokens.has('keep-alive')) && !untilClose;
    this.lasting = keepAlive;
    let answer;
    let raised = null;
    try {
      answer = this.handlers.head({ ...line, headers, upgrade, keepAlive });
    } catch (error) {
      raised = { error };
    }
    if (request && encoding !== null && !chunked) this.fail('HPE_INVALID_TRANSFER_ENCODING', 'Request has invalid `Transfer-Encoding`');
    const more = this.enter(answer, { bodiless, chunked, length, request });
    if (raised) throw raised.error;
    return more;
  }

  enter(answer, { bodiless, chunked, length, request }) {
    if (answer === 'upgrade') {
      this.state = 'upgraded';
      const { rest } = this;
      this.rest = Buffer.alloc(0);
      this.handlers.upgrade(rest);
      return false;
    }
    if (answer === 'no-body' || bodiless || (length === 0 && !chunked) || (request && length === null && !chunked)) {
      this.done();
      return true;
    }
    this.left = length ?? 0;
    this.state = chunked ? 'size' : length === null ? 'until-close' : 'fixed';
    return true;
  }

  fixed() {
    const bytes = this.take(Math.min(this.left, this.rest.length));
    this.left -= bytes.length;
    this.handlers.body(bytes);
    if (this.left === 0) this.done();
    return true;
  }

  size() {
    const end = this.rest.indexOf(LINE_END);
    const line = this.rest.toString('latin1', 0, end === -1 ? Math.min(this.rest.length, MAX_EXTENSION + 1) : end);
    const digits = /^[0-9a-fA-F]*/.exec(line)[0].length;
    const wrong = /^[0-9a-fA-F]+[ \t]*(?:;|$)/.test(line) ? -1 : digits;
    if (wrong !== -1 && wrong < line.length) this.fail('HPE_INVALID_CHUNK_SIZE', 'Invalid character in chunk size', wrong);
    if (line.length > MAX_EXTENSION) this.fail('HPE_CHUNK_EXTENSIONS_OVERFLOW', 'Chunk extensions overflow', line.length);
    if (end === -1) return false;
    this.take(end + 2);
    this.left = parseInt(line, 16);
    this.state = this.left === 0 ? 'trailers' : 'chunk';
    return true;
  }

  chunk() {
    const bytes = this.take(Math.min(this.left, this.rest.length));
    this.left -= bytes.length;
    this.handlers.body(bytes);
    if (this.left === 0) this.state = 'chunk-end';
    return true;
  }

  chunkEnd() {
    for (const [i, byte] of [CR, LF].entries()) {
      if (this.rest.length <= i) return false;
      if (this.rest[i] !== byte) this.fail('HPE_STRICT', 'Expected LF after chunk data', i);
    }
    this.take(2);
    this.state = 'size';
    return true;
  }

  trailer() {
    const found = scanTrailers(this.rest, this.maxHeaderSize);
    if (found === null) return false;
    this.take(found.size);
    this.done(found.headers);
    return true;
  }
}

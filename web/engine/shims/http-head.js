export const METHODS = ['ACL', 'BIND', 'CHECKOUT', 'CONNECT', 'COPY', 'DELETE', 'GET', 'HEAD', 'LINK', 'LOCK', 'M-SEARCH', 'MERGE', 'MKACTIVITY', 'MKCALENDAR', 'MKCOL', 'MOVE', 'NOTIFY', 'OPTIONS', 'PATCH', 'POST', 'PROPFIND', 'PROPPATCH', 'PURGE', 'PUT', 'QUERY', 'REBIND', 'REPORT', 'SEARCH', 'SOURCE', 'SUBSCRIBE', 'TRACE', 'UNBIND', 'UNLINK', 'UNLOCK', 'UNSUBSCRIBE'];

const RTSP = ['ANNOUNCE', 'DESCRIBE', 'FLUSH', 'GET_PARAMETER', 'PAUSE', 'PLAY', 'PRI', 'RECORD', 'REDIRECT', 'SETUP', 'SET_PARAMETER', 'TEARDOWN'];
const KNOWN = new Set(METHODS);
const VERSIONS = new Set(['0.9', '1.0', '1.1', '2.0']);
const PROTOCOL = 'HTTP/';
const PROTOCOL_EXPECTED = 'Expected HTTP/, RTSP/ or ICE/';
const [TAB, LF, CR, SPACE, DOT, ZERO, NINE, COLON, DELETE] = [9, 10, 13, 32, 46, 48, 57, 58, 127];
const TOKEN_BYTES = new Set(Array.from("!#$%&'*+-.^_`|~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", (char) => char.charCodeAt(0)));

const PREFIXES = new Set(['']);
for (const name of [...METHODS, ...RTSP]) for (let size = 1; size <= name.length; size++) PREFIXES.add(name.slice(0, size));

const INCOMPLETE = Symbol('needs more bytes');

export class HeadError extends Error {
  constructor(code, reason, at) {
    super(reason);
    Object.assign(this, { code, reason, at });
  }
}

const fail = (code, reason, at) => {
  throw new HeadError(code, reason, at);
};

const isDigit = (byte) => byte >= ZERO && byte <= NINE;
const isValue = (byte) => byte === TAB || (byte >= SPACE && byte !== DELETE);

class Scanner {
  constructor(bytes, limit) {
    this.bytes = bytes;
    this.at = 0;
    this.limit = limit;
    this.counted = 0;
  }

  peek() {
    if (this.at >= this.bytes.length) throw INCOMPLETE;
    return this.bytes[this.at];
  }

  text(from, to = this.at) {
    return this.bytes.toString('latin1', from, to);
  }

  count(from, reported = 0) {
    this.counted += this.at - from;
    if (this.counted >= this.limit) fail('HPE_HEADER_OVERFLOW', 'Header overflow', this.at + reported);
  }

  run(accepts, reported) {
    const from = this.at;
    while (this.at < this.bytes.length && accepts(this.bytes[this.at])) this.at += 1;
    this.count(from, reported);
    this.peek();
    return this.text(from);
  }

  method() {
    const from = this.at;
    for (;;) {
      const byte = this.peek();
      if (byte === SPACE && this.at > from) break;
      if (!PREFIXES.has(this.text(from, this.at + 1))) fail('HPE_INVALID_METHOD', 'Invalid method encountered', this.at);
      this.at += 1;
    }
    const name = this.text(from);
    if (!KNOWN.has(name)) fail('HPE_INVALID_METHOD', 'Invalid method encountered', this.at);
    return name;
  }

  version() {
    for (const char of PROTOCOL) {
      if (this.peek() !== char.charCodeAt(0)) fail('HPE_INVALID_CONSTANT', PROTOCOL_EXPECTED, this.at);
      this.at += 1;
    }
    const digit = (reason) => {
      if (!isDigit(this.peek())) fail('HPE_INVALID_VERSION', reason, this.at);
      this.at += 1;
      return this.bytes[this.at - 1] - ZERO;
    };
    const major = digit('Invalid major version');
    if (this.peek() !== DOT) fail('HPE_INVALID_VERSION', 'Expected dot', this.at);
    this.at += 1;
    const minor = digit('Invalid minor version');
    if (!VERSIONS.has(`${major}.${minor}`)) fail('HPE_INVALID_VERSION', 'Invalid HTTP version', this.at);
    return { major, minor };
  }

  lineEnd(code, reason) {
    if (this.peek() !== CR) fail(code, reason, this.at + 1);
    this.at += 1;
    if (this.peek() !== LF) fail(code, reason, this.at + 1);
    this.at += 1;
  }

  requestLine() {
    while (this.peek() === CR || this.peek() === LF) this.at += 1;
    const method = this.method();
    while (this.peek() === SPACE) this.at += 1;
    if (method !== 'CONNECT' && !/[*/A-Za-z]/.test(String.fromCharCode(this.peek()))) fail('HPE_INVALID_URL', 'Unexpected start char in url', this.at);
    const url = this.run((byte) => byte > SPACE && byte < DELETE, 0);
    if (this.peek() === CR) {
      this.lineEnd('HPE_INVALID_VERSION', 'Expected CRLF after version');
      return { method, url, major: 0, minor: 9 };
    }
    if (this.peek() !== SPACE) fail('HPE_INVALID_URL', 'Invalid char in url path', this.at);
    while (this.peek() === SPACE) this.at += 1;
    const version = this.version();
    this.lineEnd('HPE_INVALID_VERSION', 'Expected CRLF after version');
    return { method, url, ...version };
  }

  statusLine() {
    while (this.peek() === CR || this.peek() === LF) this.at += 1;
    const version = this.version();
    if (this.peek() !== SPACE) fail('HPE_INVALID_VERSION', 'Expected space after version', this.at);
    this.at += 1;
    const from = this.at;
    while (this.at < from + 3) {
      if (!isDigit(this.peek())) fail('HPE_INVALID_STATUS', 'Invalid status code', this.at);
      this.at += 1;
    }
    const statusCode = Number(this.text(from));
    let statusMessage = '';
    if (this.peek() === SPACE) {
      this.at += 1;
      statusMessage = this.run((byte) => byte !== CR && byte !== LF, 0);
    } else if (this.peek() !== CR) fail('HPE_INVALID_STATUS', 'Invalid response status', this.at);
    this.lineEnd('HPE_CR_EXPECTED', 'Missing expected CR after response line');
    return { statusCode, statusMessage, ...version };
  }

  fields() {
    const headers = [];
    const seen = { length: null, encoding: null };
    for (;;) {
      const first = this.peek();
      if (first === CR) {
        this.at += 1;
        if (this.peek() !== LF) fail('HPE_STRICT', 'Expected LF after headers', this.at);
        this.at += 1;
        return { headers, ...seen };
      }
      if (headers.length > 0 && (first === SPACE || first === TAB)) fail('HPE_INVALID_HEADER_TOKEN', 'Unexpected whitespace after header value', this.at);
      const name = this.run((byte) => TOKEN_BYTES.has(byte), 0);
      if (name === '' || this.peek() !== COLON) fail('HPE_INVALID_HEADER_TOKEN', 'Invalid header token', this.at);
      this.at += 1;
      headers.push(name, this.value(name.toLowerCase(), seen));
    }
  }

  value(name, seen) {
    if (name === 'content-length' && seen.encoding !== null) fail('HPE_INVALID_CONTENT_LENGTH', "Content-Length can't be present with Transfer-Encoding", this.at);
    if (name === 'transfer-encoding' && seen.length !== null) fail('HPE_INVALID_TRANSFER_ENCODING', "Transfer-Encoding can't be present with Content-Length", this.at);
    while (this.peek() === SPACE || this.peek() === TAB) this.at += 1;
    const from = this.at;
    if (name === 'content-length' && seen.length !== null) fail('HPE_UNEXPECTED_CONTENT_LENGTH', 'Duplicate Content-Length', from);
    const text = this.run(isValue, 1).replace(/[ \t]+$/, '');
    if (this.peek() === LF) fail('HPE_CR_EXPECTED', 'Missing expected CR after header value', this.at + 1);
    if (this.peek() !== CR) fail('HPE_INVALID_HEADER_TOKEN', 'Invalid header value char', this.at);
    if (name === 'content-length') {
      const wrong = text.search(/\D/);
      if (wrong !== -1 || text === '') fail('HPE_INVALID_CONTENT_LENGTH', text === '' ? 'Empty Content-Length' : 'Invalid character in Content-Length', from + Math.max(wrong, 0));
      seen.length = Number(text);
    } else if (name === 'transfer-encoding') seen.encoding = seen.encoding === null ? text : `${seen.encoding}, ${text}`;
    this.at += 1;
    if (this.peek() !== LF) fail('HPE_LF_EXPECTED', 'Missing expected LF after header value', this.at);
    this.at += 1;
    return text;
  }
}

const scanned = (bytes, limit, read) => {
  const scanner = new Scanner(bytes, limit);
  try {
    return { ...read(scanner), size: scanner.at };
  } catch (error) {
    if (error === INCOMPLETE) return null;
    throw error;
  }
};

export const scanRequest = (bytes, limit) => scanned(bytes, limit, (scanner) => ({ line: scanner.requestLine(), ...scanner.fields() }));
export const scanResponse = (bytes, limit) => scanned(bytes, limit, (scanner) => ({ line: scanner.statusLine(), ...scanner.fields() }));
export const scanTrailers = (bytes, limit) => scanned(bytes, limit, (scanner) => scanner.fields());

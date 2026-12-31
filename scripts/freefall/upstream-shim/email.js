import * as $ from '../../../web/freefall/py/rt.js';

const latin = (bytes) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1');
const raw = (text) => new Uint8Array(Buffer.from(text, 'latin1'));

class Message {
  constructor(text) {
    const split = text.indexOf('\r\n\r\n');
    this.head = (split < 0 ? text : text.slice(0, split)).split('\r\n').filter(Boolean).map((line) => {
      const colon = line.indexOf(':');
      return [line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()];
    });
    this.body = split < 0 ? '' : text.slice(split + 4);
  }
  get(name, fallback = null) {
    const found = this.head.find(([key]) => key === String(name).toLowerCase());
    return found ? found[1] : fallback;
  }
  __getitem__(name) {
    return this.get(name);
  }
  params(header) {
    const value = this.get(header);
    if (value === null) return new Map();
    return new Map([...value.matchAll(/;\s*([\w*-]+)=(?:"((?:\\.|[^"\\])*)"|([^;]*))/g)].map((m) => [m[1].toLowerCase(), m[2] === undefined ? m[3].trim() : m[2].replace(/\\(.)/g, '$1')]));
  }
  get_param(name, ...rest) {
    const options = rest.at(-1) instanceof $.KW ? rest.pop().o : {};
    const [fallback = options.failobj ?? null, header = options.header ?? 'content-type'] = rest;
    return this.params(header).get(name.toLowerCase()) ?? fallback;
  }
  get_filename() {
    return this.params('content-disposition').get('filename') ?? this.params('content-type').get('name') ?? null;
  }
  get_content_type() {
    return (this.get('content-type') ?? 'text/plain').split(';')[0].trim().toLowerCase();
  }
  get_payload(...rest) {
    const decode = rest.at(-1) instanceof $.KW ? rest.pop().o.decode : rest[1];
    return decode ? raw(this.body) : this.body;
  }
  get_content() {
    if (!this.get_content_type().startsWith('text/')) return raw(this.body);
    return new TextDecoder(this.get_param('charset') ?? 'us-ascii').decode(raw(this.body));
  }
  iter_parts() {
    const boundary = this.get_param('boundary');
    if (boundary === null) return [];
    return `\r\n${this.body}`
      .split(`\r\n--${boundary}`)
      .slice(1)
      .filter((part) => !part.startsWith('--'))
      .map((part) => new Message(part.slice(part.indexOf('\r\n') + 2)));
  }
}

export const HTTP = Object.freeze({});
export const BytesParser = () => ({ parsebytes: (data) => new Message(latin(data)) });

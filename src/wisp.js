import { createHash, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { BlockList, connect, isIP } from 'node:net';

export const WISP_PATH = '/__thebird/wisp';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const BUFFER_PACKETS = 128;
const CONTINUE_EVERY = 32;
const MAX_MESSAGE_BYTES = 4 * 1024 * 1024;
const PACKET = { connect: 1, data: 2, continue: 3, close: 4 };
const REASON = { voluntary: 0x02, networkError: 0x03, invalid: 0x41, unreachable: 0x42, refused: 0x44, blocked: 0x48 };
const OPCODE = { continuation: 0, text: 1, binary: 2, close: 8, ping: 9, pong: 10 };

const RANGES = {
  loopback: ['127.0.0.0/8', '::1/128'],
  unspecified: ['0.0.0.0/8', '::/128'],
  'link-local': ['169.254.0.0/16', 'fe80::/10'],
  private: ['10.0.0.0/8', '100.64.0.0/10', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7'],
  reserved: ['192.0.0.0/24', '198.18.0.0/15', '224.0.0.0/3', '::/96', '::ffff:0:0:0/96', '64:ff9b:1::/48', '100::/64', '2002::/16', 'fec0::/10', 'ff00::/8'],
};
const KINDS = Object.entries(RANGES).map(([kind, ranges]) => {
  const list = new BlockList();
  for (const range of ranges) {
    const [net, bits] = range.split('/');
    list.addSubnet(net, Number(bits), `ipv${isIP(net)}`);
    if (isIP(net) === 4) list.addSubnet(`64:ff9b::${net}`, 96 + Number(bits), 'ipv6');
  }
  return [kind, list];
});

export const classify = (address) => KINDS.find(([, list]) => list.check(address.split('%')[0], `ipv${isIP(address)}`))?.[0] ?? 'public';

const parsePortRanges = (text = '') => text.split(',').map((part) => part.trim()).filter(Boolean).map((part) => {
  const [low, high = low] = part.split('-').map(Number);
  return [low, high];
}).filter(([low, high]) => Number.isInteger(low) && Number.isInteger(high) && low >= 1 && high <= 65535 && low <= high);

export const defaultPolicy = (env = process.env) => ({
  loopback: env.THEBIRD_WISP_ALLOW_LOOPBACK === '1',
  localPorts: parsePortRanges(env.THEBIRD_WISP_ALLOW_LOCAL_PORTS),
  private: env.THEBIRD_WISP_ALLOW_PRIVATE === '1',
  hosts: (env.THEBIRD_WISP_HOSTS ?? '').split(',').filter(Boolean),
});

const onLocalPort = (policy, port) => (policy.localPorts ?? []).some(([low, high]) => port >= low && port <= high);

export const permitted = (kind, policy, port) => kind === 'public'
  || (kind === 'loopback' && (policy.loopback || onLocalPort(policy, port)))
  || (kind === 'private' && (policy.private || onLocalPort(policy, port)));

const frame = (opcode, payload) => {
  const length = payload.length;
  const header = length < 126 ? Buffer.from([0x80 | opcode, length]) : length < 65536 ? Buffer.from([0x80 | opcode, 126, length >> 8, length & 255]) : Buffer.concat([Buffer.from([0x80 | opcode, 127]), Buffer.alloc(8)]);
  if (length >= 65536) header.writeBigUInt64BE(BigInt(length), 2);
  return Buffer.concat([header, payload]);
};

const packet = (type, stream, payload = Buffer.alloc(0)) => {
  const head = Buffer.alloc(5);
  head[0] = type;
  head.writeUInt32LE(stream, 1);
  return Buffer.concat([head, payload]);
};

const CONTINUE_PAYLOAD = Buffer.alloc(4);
CONTINUE_PAYLOAD.writeUInt32LE(BUFFER_PACKETS);

const digest = (text) => createHash('sha256').update(text).digest();

const paired = ({ url, headers: { origin } }, pair) => pair !== undefined && origin === pair.origin && timingSafeEqual(digest(new URL(url, 'http://relay').searchParams.get('pair') ?? ''), digest(pair.token));

const rulesFor = (request, policy, pair) => {
  const { host = '', origin } = request.headers;
  const name = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (isIP(name) === 0 && !/(^|\.)localhost$/.test(name) && !(policy.hosts ?? []).includes(name)) return undefined;
  if (origin === undefined || origin === `http://${host}` || origin === `https://${host}`) return policy;
  return paired(request, pair) ? {} : undefined;
};

export const serveWisp = (server, options) => server.on('upgrade', (request, socket, head) => request.url.split('?')[0] === WISP_PATH && handleWispUpgrade(request, socket, head, options));

export function handleWispUpgrade(req, socket, head, { policy = defaultPolicy(), pair, resolve = (host) => lookup(host).then((entry) => entry.address) } = {}) {
  const key = req.headers['sec-websocket-key'];
  if (req.method !== 'GET' || String(req.headers.upgrade).toLowerCase() !== 'websocket' || !key || req.headers['sec-websocket-version'] !== '13') return socket.end('HTTP/1.1 400 Bad Request\r\nconnection: close\r\n\r\n');
  const rules = rulesFor(req, policy, pair);
  if (!rules) return socket.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n');
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${accept}\r\n\r\n`);
  const streams = new Map();
  let pending = head?.length ? Buffer.from(head) : Buffer.alloc(0);
  let message = [];
  let messageBytes = 0;
  let messageOpcode = 0;
  let open = true;
  const send = (opcode, payload) => open && !socket.destroyed && socket.write(frame(opcode, payload));
  const sendPacket = (type, stream, payload) => send(OPCODE.binary, packet(type, stream, payload));
  const closeStream = (id, reason) => {
    const entry = streams.get(id);
    if (!entry) return;
    streams.delete(id);
    entry.target?.destroy();
    sendPacket(PACKET.close, id, Buffer.from([reason]));
  };
  const forward = (id, entry, payload) => {
    entry.received += 1;
    if (!entry.target.write(payload)) entry.blocked = true;
    else if (entry.received % CONTINUE_EVERY === 0) sendPacket(PACKET.continue, id, CONTINUE_PAYLOAD);
  };
  const openStream = async (id, payload) => {
    if (streams.has(id)) return closeStream(id, REASON.invalid);
    if (payload.length < 3 || payload[0] !== 1) return sendPacket(PACKET.close, id, Buffer.from([REASON.invalid]));
    const port = payload.readUInt16LE(1);
    const host = payload.subarray(3).toString('utf8');
    const entry = { target: null, held: [], received: 0, blocked: false };
    streams.set(id, entry);
    let address;
    try {
      address = isIP(host) ? host : await resolve(host);
    } catch {
      return closeStream(id, REASON.unreachable);
    }
    if (streams.get(id) !== entry) return;
    if (port === 0 || !permitted(classify(address), rules, port)) return closeStream(id, REASON.blocked);
    entry.target = connect({ host: address, port });
    entry.target.on('data', (chunk) => sendPacket(PACKET.data, id, chunk) || entry.target.pause());
    entry.target.on('end', () => closeStream(id, REASON.voluntary));
    entry.target.on('error', (error) => closeStream(id, error.code === 'ECONNREFUSED' ? REASON.refused : REASON.networkError));
    entry.target.on('drain', () => { if (entry.blocked) { entry.blocked = false; sendPacket(PACKET.continue, id, CONTINUE_PAYLOAD); } });
    for (const early of entry.held.splice(0)) forward(id, entry, early);
  };
  const onPacket = (bytes) => {
    if (bytes.length < 5) return;
    const type = bytes[0];
    const id = bytes.readUInt32LE(1);
    const payload = bytes.subarray(5);
    if (type === PACKET.connect) return void openStream(id, payload);
    const entry = streams.get(id);
    if (!entry) return;
    if (type === PACKET.close) {
      streams.delete(id);
      return void entry.target?.destroy();
    }
    if (type !== PACKET.data) return;
    if (entry.target) forward(id, entry, payload);
    else entry.held.push(payload);
  };
  const end = () => {
    if (!open) return;
    open = false;
    for (const entry of streams.values()) entry.target?.destroy();
    streams.clear();
    socket.destroy();
  };
  const onFrame = (fin, opcode, payload) => {
    if (opcode === OPCODE.close) {
      send(OPCODE.close, payload.subarray(0, 2));
      return end();
    }
    if (opcode === OPCODE.ping) return send(OPCODE.pong, payload);
    if (opcode === OPCODE.pong) return;
    if (opcode !== OPCODE.continuation) {
      message = [];
      messageBytes = 0;
      messageOpcode = opcode;
    }
    message.push(payload);
    messageBytes += payload.length;
    if (messageBytes > MAX_MESSAGE_BYTES) return end();
    if (!fin) return;
    const whole = Buffer.concat(message);
    message = [];
    messageBytes = 0;
    if (messageOpcode === OPCODE.binary) onPacket(whole);
  };
  const drain = () => {
    for (;;) {
      if (pending.length < 2) return;
      const fin = (pending[0] & 0x80) !== 0;
      const opcode = pending[0] & 0x0f;
      const masked = (pending[1] & 0x80) !== 0;
      let length = pending[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (pending.length < 4) return;
        length = pending.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (pending.length < 10) return;
        length = Number(pending.readBigUInt64BE(2));
        offset = 10;
      }
      if (!masked || length > MAX_MESSAGE_BYTES) return end();
      if (pending.length < offset + 4 + length) return;
      const mask = pending.subarray(offset, offset + 4);
      const payload = Buffer.from(pending.subarray(offset + 4, offset + 4 + length));
      for (let index = 0; index < payload.length; index += 1) payload[index] ^= mask[index & 3];
      pending = pending.subarray(offset + 4 + length);
      onFrame(fin, opcode, payload);
      if (!open) return;
    }
  };
  socket.on('data', (chunk) => { pending = pending.length ? Buffer.concat([pending, chunk]) : chunk; drain(); });
  socket.on('drain', () => { for (const { target } of streams.values()) target?.resume(); });
  socket.on('close', end);
  socket.on('error', end);
  sendPacket(PACKET.continue, 0, CONTINUE_PAYLOAD);
  drain();
}

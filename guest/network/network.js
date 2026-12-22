import { execFile } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer as createTcpServer, isIP } from 'node:net';
import { Readable } from 'node:stream';
import { arrayBuffer } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { link } from './rpc.js';
import { framePort } from './frame-port.js';

const { createServer } = process.getBuiltinModule('node:http');
const tls = () => process.getBuiltinModule('node:tls');
const ADDRESS = [198, 18, 0, 1];
const TYPE_A = 1;
const TLS_HELLO = 0x16;
const USERS_COMPUTER = /^host\.internal(?=:|$)/i;
const folder = '/var/lib/thebird';
const run = promisify(execFile);
const port = framePort(process.stdout.write.bind(process.stdout));
const page = link(port);
const key = readFileSync(`${folder}/site.key`);
const authority = readFileSync(`${folder}/ca.crt`, 'utf8');
const contexts = new Map();

const certify = async (name) => {
  const { stdout } = await run('openssl', ['req', '-x509', '-config', new URL('./site.cnf', import.meta.url).pathname, '-CA', `${folder}/ca.crt`, '-CAkey', `${folder}/ca.key`, '-key', `${folder}/site.key`, '-days', '90', '-addext', `subjectAltName=${isIP(name) ? 'IP' : 'DNS'}:${name}`]);
  return tls().createSecureContext({ key, cert: stdout + authority, ca: [] });
};

const contextOf = (name) => {
  if (!contexts.has(name)) contexts.set(name, certify(name));
  return contexts.get(name);
};

async function* chunksOf(stream) {
  let next = page.read(stream);
  try {
    for (let bytes = await next; bytes !== null; bytes = await next) {
      next = page.read(stream);
      yield bytes;
    }
  } finally {
    page.post.cancel(stream);
  }
}

const pairs = (raw) => Array.from({ length: raw.length / 2 }, (_, at) => [raw[2 * at].toLowerCase(), raw[2 * at + 1]]);

const web = createServer(async (request, response) => {
  const call = new AbortController();
  response.on('close', () => call.abort());
  response.sendDate = false;
  try {
    const host = request.headers.host ?? request.socket.servername ?? request.socket.localAddress;
    const url = `${request.socket.encrypted ? 'https' : 'http'}://${host.replace(USERS_COMPUTER, 'localhost')}${request.url}`;
    const { status, statusText, headers, stream } = await page.fetch({ url, method: request.method, headers: pairs(request.rawHeaders), body: new Uint8Array(await arrayBuffer(request)) }, call.signal);
    response.writeHead(status, statusText || undefined, headers.flat());
    if (stream === null) response.end();
    else await pipeline(Readable.from(chunksOf(stream)), response);
  } catch (error) {
    if (call.signal.aborted) return;
    if (response.headersSent) response.destroy(error);
    else response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }).end(`${error.message}\n`);
  }
});
web.requestTimeout = 0;

const secure = async (socket) => {
  const secureContext = await contextOf(socket.localAddress);
  const SNICallback = (name, done) => contextOf(name).then((context) => done(null, context), done);
  const { TLSSocket } = tls();
  web.emit('connection', new TLSSocket(socket, { isServer: true, secureContext, SNICallback }).on('error', () => socket.destroy()));
};

const accept = (socket) => {
  socket.on('error', () => {});
  socket.once('data', (bytes) => {
    socket.pause();
    socket.unshift(bytes);
    if (bytes[0] === TLS_HELLO) return secure(socket);
    web.emit('connection', socket);
    socket.resume();
  });
};
const listen = (at) => once(createTcpServer({ allowHalfOpen: true, noDelay: true }, accept).listen(at, '0.0.0.0'), 'listening');

const names = createSocket('udp4');
names.on('message', (query, { port: from, address }) => {
  let end = 12;
  while (query[end]) end += query[end] + 1;
  end += 5;
  if (end > query.length) return;
  const known = query.readUInt16BE(end - 4) === TYPE_A;
  const reply = Buffer.concat([query.subarray(0, end), Buffer.from(known ? [0xc0, 12, 0, 1, 0, 1, 0, 0, 1, 44, 0, 4, ...ADDRESS] : [])]);
  reply.set([0x81, 0x80, 0, 1, 0, known ? 1 : 0, 0, 0, 0, 0], 2);
  names.send(reply, from, address);
});

process.stdin.on('data', (bytes) => port.take(bytes));
process.stdin.on('end', () => process.exit(0));
await Promise.all([listen(80), listen(443), once(names.bind(53, '0.0.0.0'), 'listening')]);
await run('ip', ['link', 'set', 'eth0', 'up']);
page.post.ready();

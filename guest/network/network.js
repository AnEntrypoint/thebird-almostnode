import { execFile, spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as createTcpServer, isIP } from 'node:net';
import { arrayBuffer } from 'node:stream/consumers';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { link } from './rpc.js';
import { framePort } from './frame-port.js';

const { createServer } = process.getBuiltinModule('node:http');
const tls = () => process.getBuiltinModule('node:tls');
const ADDRESS = [198, 18, 0, 1];
const TYPE_A = 1;
const TLS_HELLO = 0x16;
const FASTEST = 'TLS_CHACHA20_POLY1305_SHA256:ECDHE-ECDSA-CHACHA20-POLY1305';
const USERS_COMPUTER = /^host\.internal(?=:|$)/i;
const PAGE = '/run/kw/bin/page-network';
const AGAIN_MS = 100;
const folder = '/var/lib/thebird';
const SITE_KEY = '/run/thebird/site.key';
const run = promisify(execFile);
const contexts = new Map();
let joined = Promise.withResolvers();

const join = async () => {
  while (!existsSync(PAGE)) await wait(AGAIN_MS);
  const child = spawn(PAGE, { stdio: ['pipe', 'pipe', 'ignore'] });
  const port = framePort((bytes) => child.stdin.write(bytes));
  const page = link(port);
  child.stdin.on('error', () => {});
  child.stdout.on('data', (bytes) => port.take(bytes));
  const ready = page.ready().then(() => joined.resolve(page), () => {});
  await new Promise((done) => child.on('error', done).on('close', done));
  page.close();
  await ready;
  if (await Promise.race([joined.promise, null])) joined = Promise.withResolvers();
  await wait(AGAIN_MS);
};

const identity = async () => {
  await joined.promise;
  if (!existsSync(`${folder}/ca.crt`)) await run('bash', [new URL('./authority', import.meta.url).pathname]);
  const { privateKey: key } = generateKeyPairSync('ec', { namedCurve: 'P-256', publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  writeFileSync(SITE_KEY, key, { mode: 0o600 });
  return { key, authority: readFileSync(`${folder}/ca.crt`, 'utf8') };
};

const certify = async (name) => {
  const { key, authority } = await trusted;
  const { stdout } = await run('openssl', ['req', '-x509', '-config', new URL('./site.cnf', import.meta.url).pathname, '-CA', `${folder}/ca.crt`, '-CAkey', `${folder}/ca.key`, '-key', SITE_KEY, '-days', '90', '-addext', `subjectAltName=${isIP(name) ? 'IP' : 'DNS'}:${name}`]);
  const { createSecureContext, DEFAULT_CIPHERS } = tls();
  return createSecureContext({ key, cert: stdout + authority, ca: [], ciphers: `${FASTEST}:${DEFAULT_CIPHERS}`, honorCipherOrder: true });
};

const contextOf = (name) => {
  if (!contexts.has(name)) {
    const made = certify(name);
    made.catch(() => contexts.delete(name));
    contexts.set(name, made);
  }
  return contexts.get(name);
};

async function* chunksOf(page, stream, signal) {
  const read = () => {
    const next = page.read(stream, signal);
    next.catch(() => {});
    return next;
  };
  try {
    let next = read();
    for (let bytes = await next; bytes !== null; bytes = await next) {
      next = read();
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
    const page = await joined.promise;
    const { status, statusText, headers, stream } = await page.fetch({ url, method: request.method, headers: pairs(request.rawHeaders), body: new Uint8Array(await arrayBuffer(request)) }, call.signal);
    response.writeHead(status, statusText || undefined, headers.flat());
    if (stream !== null) for await (const bytes of chunksOf(page, stream, call.signal)) if (!response.write(bytes)) await once(response, 'drain', { signal: call.signal });
    response.end();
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
    if (bytes[0] === TLS_HELLO) return void secure(socket).catch(() => socket.destroy());
    web.emit('connection', socket);
    socket.resume();
  });
};
const listen = (at) => once(createTcpServer({ allowHalfOpen: true, noDelay: true }, accept).listen(at, '0.0.0.0'), 'listening');

const names = createSocket('udp4');
names.on('message', async (query, { port: from, address }) => {
  let end = 12;
  while (query[end]) end += query[end] + 1;
  end += 5;
  if (end > query.length) return;
  const known = query.readUInt16BE(end - 4) === TYPE_A;
  const reply = Buffer.concat([query.subarray(0, end), Buffer.from(known ? [0xc0, 12, 0, 1, 0, 1, 0, 0, 1, 44, 0, 4, ...ADDRESS] : [])]);
  reply.set([0x81, 0x80, 0, 1, 0, known ? 1 : 0, 0, 0, 0, 0], 2);
  await trusted;
  names.send(reply, from, address);
});

const trusted = identity();
await Promise.all([listen(80), listen(443), once(names.bind(53, '0.0.0.0'), 'listening')]);
await run('ip', ['link', 'set', 'eth0', 'up']);
for (;;) await join();

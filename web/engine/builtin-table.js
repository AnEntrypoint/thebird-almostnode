import * as pathShim from './shims/path.js';
import httpShim, { internals as httpInternals } from './shims/http.js';
import httpsShim from './shims/https.js';
import netShim from './shims/net.js';
import eventsShim from './shims/events.js';
import streamShim from './shims/stream.js';
import * as urlShim from './shims/url.js';
import * as querystringShim from './shims/querystring.js';
import * as utilShim from './shims/util.js';
import { Console } from './shims/console.js';
import * as ttyShim from './shims/tty.js';
import * as osShim from './shims/os.js';
import * as cryptoShim from './shims/crypto.js';
import zlibShim from './shims/zlib.js';
import * as dnsShim from './shims/dns.js';
import bufferShim from './shims/buffer.js';
import * as perfHooksShim from './shims/perf_hooks.js';
import * as workerThreadsShim from './shims/worker_threads.js';
import * as v8Shim from './shims/v8.js';
import * as readlineShim from './shims/readline.js';
import tlsShim from './shims/tls.js';
import * as http2Shim from './shims/http2.js';
import * as clusterShim from './shims/cluster.js';
import * as dgramShim from './shims/dgram.js';
import * as vmShim from './shims/vm.js';
import * as inspectorShim from './shims/inspector.js';
import * as asyncHooksShim from './shims/async_hooks.js';
import * as domainShim from './shims/domain.js';
import * as diagnosticsChannelShim from './shims/diagnostics_channel.js';
import assertShim from './shims/assert.js';
import * as timersPromisesShim from './shims/timers_promises.js';
import { StringDecoder } from './string-decoder.js';

const open = (space) => Object.fromEntries(Object.entries(space).filter(([name]) => name !== 'default'));

const timersModule = () => {
  const timers = { promises: open(timersPromisesShim) };
  for (const name of ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate']) Object.defineProperty(timers, name, { enumerable: true, get: () => globalThis[name] });
  return timers;
};

const path = open(pathShim);
const timers = timersModule();
const inspector = open(inspectorShim);
const util = open(utilShim);

export const builtinModules = {
  path,
  http: httpShim,
  https: httpsShim,
  net: netShim,
  events: eventsShim,
  stream: streamShim,
  buffer: bufferShim,
  url: open(urlShim),
  querystring: open(querystringShim),
  util,
  tty: open(ttyShim),
  os: open(osShim),
  crypto: open(cryptoShim),
  zlib: zlibShim,
  dns: open(dnsShim),
  child_process: {},
  assert: assertShim,
  string_decoder: { StringDecoder },
  timers,
  ...httpInternals,
  perf_hooks: open(perfHooksShim),
  worker_threads: open(workerThreadsShim),
  v8: open(v8Shim),
  readline: open(readlineShim),
  tls: tlsShim,
  http2: open(http2Shim),
  cluster: open(clusterShim),
  dgram: open(dgramShim),
  vm: open(vmShim),
  inspector,
  'inspector/promises': inspector,
  async_hooks: open(asyncHooksShim),
  domain: open(domainShim),
  diagnostics_channel: open(diagnosticsChannelShim),
  console: { ...console, Console },
  'util/types': util.types,
  'path/posix': path.posix ?? path,
  'path/win32': path.win32,
  'timers/promises': timers.promises,
};

export const SCHEME_ONLY = new Set(['sea', 'sqlite', 'test', 'test/reporters']);

export const PUBLIC_NAMES = Object.freeze('_http_agent _http_client _http_common _http_incoming _http_outgoing _http_server _stream_duplex _stream_passthrough _stream_readable _stream_transform _stream_wrap _stream_writable _tls_common _tls_wrap assert assert/strict async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns dns/promises domain events fs fs/promises http http2 https inspector inspector/promises module net os path path/posix path/win32 perf_hooks process punycode querystring readline readline/promises repl stream stream/consumers stream/promises stream/web string_decoder sys timers timers/promises tls trace_events tty url util util/types v8 vm wasi worker_threads zlib node:sea node:sqlite node:test node:test/reporters'.split(' '));

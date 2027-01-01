import * as $ from './freefall/py/rt.js';
import * as $aio from './freefall/py/asyncio.js';
import * as json from './freefall/py/json.js';
import * as os from './freefall/py/os.js';
import * as sqlite3 from './freefall/py/sqlite3.js';
import * as vfs from './freefall/py/vfs.js';
import { exceptions } from './freefall/py/websockets.js';
import './freefall/app/index.js';
import { parse_line } from './freefall/app/commands.js';
import { load_config } from './freefall/app/config.js';
import * as http from './freefall/app/providers/_http.js';
import { Hub } from './freefall/app/server/__init__.js';

const KEY_ENV = { openrouter: 'OPENROUTER_API_KEY', anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', 'openai-compatible': 'OPENAI_COMPATIBLE_API_KEY' };
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const hostOf = (base) => (URL.canParse(base) ? new URL(base).hostname : '');

const pooled = http.client;
http.$set('client', (baseUrl = '') => {
  const client = pooled(baseUrl);
  client.headers.pop('user-agent', null);
  if (hostOf(baseUrl) === 'api.anthropic.com') client.headers.__setitem__('anthropic-dangerous-direct-browser-access', 'true');
  return client;
});

const TRIES = 3;
const sse = http.sse_json;
const spoke = (event) => [...(event.get?.('choices') ?? [])].some((choice) => choice.get('delta')?.get('content') || choice.get('finish_reason') === 'length');
http.$set('sse_json', (...args) =>
  $aio.agen(
    (function* () {
      for (let attempt = 1; ; attempt += 1) {
        const stream = $aio.aiter(sse(...args));
        let chat = false;
        let said = false;
        for (;;) {
          const next = yield* $aio.anext(stream);
          if (next.done) break;
          chat ||= Boolean(next.value.get?.('choices'));
          said ||= spoke(next.value);
          yield $aio.item(next.value);
        }
        if (!chat || said || attempt === TRIES) return;
      }
    })(),
  ),
);

const vendorOf = (base, protocol) => {
  const host = hostOf(base);
  if (host === 'openrouter.ai') return 'openrouter';
  if (protocol === 'anthropic-messages' || host === 'api.anthropic.com') return 'anthropic';
  if (host === 'api.openai.com') return 'openai';
  return 'openai-compatible';
};

const ROOM = { max_tokens: 8000, max_turns: 25, max_seconds: 1800 };

const load = (overrides) => load_config($.kw({ overrides: $.dictOf(...Object.entries(overrides)) }));

const configOf = (model) => {
  const base = String(model.baseUrl ?? '').replace(/\/+$/, '').replace(/\/chat\/completions$/, '').replace(/\/messages$/, '');
  const name = model.model ?? '';
  if (model.provider === 'fake:demo') return load({ provider: 'fake:demo', decider: 'local' });
  if (!base || !name || name === 'auto') return load({ decider: 'local' });
  const vendor = vendorOf(base, model.protocol);
  if (model.apiKey) os.environ.set(KEY_ENV[vendor], model.apiKey);
  else os.environ.pop(KEY_ENV[vendor], null);
  const config = load({ provider: `${vendor}:${name}`, decider: `structured:${vendor}:${name}`, ...ROOM });
  config.base_urls.set(vendor, base);
  return config;
};

const enrich = (text) => {
  if (!text.includes('"computer.commands"')) return text;
  const event = JSON.parse(text);
  if (event.type !== 'computer.commands') return text;
  for (const command of event.data.cmds) {
    const element = command.element;
    const named = element ? { table: element.table ?? null, number: element.n ?? null, get: (n) => (n === (element.n ?? null) ? $.dictOf(['n', n]) : null) } : null;
    const parsed = parse_line(command.line, $.kw({ elements: named }));
    if ($.hasattr(parsed, 'verb')) {
      command.verb = parsed.verb;
      command.args = JSON.parse(json.dumps($.dictOf(...parsed.args.items().filter(([key]) => key !== 'element' && key !== 'table'))));
    } else command.rejected = $.getattr(parsed, 'reason', 'not a command line');
  }
  return JSON.stringify(event);
};

class Socket {
  constructor(deliver, closed) {
    this.request = { path: '/v1/session' };
    this.inbox = new $aio.Queue();
    this.deliver = deliver;
    this.closed = closed;
    this.open = true;
  }
  push(item) {
    this.inbox.put_nowait(typeof item === 'string' ? item : new Uint8Array(item));
  }
  end() {
    this.inbox.put_nowait(null);
  }
  *drained() {
    while (this.open && !this.inbox.empty()) yield* $aio.sleep(0);
  }
  *recv() {
    const item = yield* this.inbox.get();
    if (item === null) throw new exceptions.ConnectionClosed(null, null);
    return item;
  }
  __aiter__() {
    const inbox = this.inbox;
    return $aio.agen(
      (function* () {
        for (;;) {
          const item = yield* inbox.get();
          if (item === null) return;
          yield $aio.item(item);
        }
      })(),
    );
  }
  *send(data) {
    if (this.open && typeof data === 'string') this.deliver(enrich(data));
  }
  *close(code = 1000, reason = '') {
    if (this.open) {
      this.open = false;
      this.closed(reason);
    }
    this.end();
  }
}

const reader = (line) => ({
  *readline() {
    return line;
  },
});
const writer = () => {
  const chunks = [];
  return {
    write: (data) => void chunks.push(data),
    *drain() {},
    close() {},
    text: () => chunks.map((chunk) => decoder.decode(chunk)).join(''),
  };
};

let hub = null;
let current = null;
const tasks = new Set();

export const boot = async ({ wasmBinary, state } = {}) => {
  if (state) vfs.memory.restore(state);
  await sqlite3.load(wasmBinary);
};
export const onStateChange = (changed) => {
  vfs.memory.changed = changed;
};
export const snapshot = () => vfs.memory.snapshot();

export const configure = (model) => {
  const config = configOf(model);
  config.drive_allowed = true;
  if (hub === null) hub = Hub(config);
  else hub.cfg = config;
};

export const disconnect = () => {
  if (current === null) return;
  current.open = false;
  current.end();
  current = null;
};

export const connect = (deliver, closed) => {
  disconnect();
  current = new Socket(deliver, closed);
  const task = $aio.ensure_future(hub.websocket(current));
  tasks.add(task);
  task.add_done_callback(() => {
    tasks.delete(task);
    if (!task.cancelled() && task.exception() !== null) console.error('freefall: session failed', task.exception());
  });
};

export const receive = (item) => current?.push(item);

export const control = async (request) => {
  if (current !== null) await $aio.toPromise(current.drained());
  const out = writer();
  const line = encoder.encode(`${JSON.stringify({ ...JSON.parse(request), token: hub.control_token })}\n`);
  await $aio.toPromise(hub.control(reader(line), out));
  return out.text();
};

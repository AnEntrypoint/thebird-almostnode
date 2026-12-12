import { messageOf } from './common.js';
const NONE = { type: 'object', properties: {}, additionalProperties: false };
const DEFAULT_LINES = 60;
const MAX_LINES = 500;
const SNAPSHOT_KEYS = ['pane', 'run', 'gm'];

const reply = (id, result) => ({ jsonrpc: '2.0', id, result });
const fault = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const text = (value, isError = false) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], ...(isError ? { isError: true } : {}) });

export const mcpServer = ({ info, tools, protocolVersion = '2024-11-05' }) => {
  const list = Object.entries(tools).map(([name, { description, input = NONE }]) => ({ name, description, inputSchema: input }));
  const dispatch = async (message) => {
    if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return fault(null, -32600, 'invalid request');
    const id = message.id ?? null;
    if (message.method.startsWith('notifications/')) return null;
    if (message.method === 'initialize') return reply(id, { protocolVersion, serverInfo: info, capabilities: { tools: {} } });
    if (message.method === 'tools/list') return reply(id, { tools: list });
    if (message.method === 'tools/call') {
      const name = message.params?.name;
      if (typeof name !== 'string' || !Object.hasOwn(tools, name)) return fault(id, -32602, `unknown tool: ${name}`);
      try {
        return reply(id, text(await tools[name].run(message.params.arguments ?? {})));
      } catch (error) {
        return reply(id, text({ error: messageOf(error) }, true));
      }
    }
    return fault(id, -32601, `method not found: ${message.method}`);
  };
  const handle = async (body) => {
    if (!Array.isArray(body)) return dispatch(body);
    const replies = (await Promise.all(body.map(dispatch))).filter((one) => one !== null);
    return replies.length ? replies : null;
  };
  return { list, summary: list.map(({ name, description }) => ({ name, description })), dispatch, handle };
};

export const thebirdHub = ({ ports, now = Date.now, staleMs = 5000 }) => {
  let latest = null;
  const fresh = () => {
    const ageMs = now() - latest.updatedAt;
    return { current: ageMs <= staleMs, ageMs, stale: ageMs > staleMs };
  };
  const lines = (count) => (Number.isFinite(count) ? Math.min(MAX_LINES, Math.max(1, Math.trunc(count))) : DEFAULT_LINES);
  const tools = {
    thebird_pane: {
      description: 'Read the last lines of the thebird terminal screen from the latest page snapshot (read-only).',
      input: { type: 'object', properties: { lines: { type: 'number', minimum: 1, maximum: MAX_LINES } }, additionalProperties: false },
      run(args) {
        if (latest === null) return { current: false, stale: true, ageMs: null, lines: [] };
        const pane = latest.pane ?? {};
        const screen = Array.isArray(pane.lines) ? pane.lines.map(String) : [];
        return { updatedAt: latest.updatedAt, ...fresh(), cols: pane.cols ?? null, rows: pane.rows ?? null, cursor: pane.cursor ?? null, lines: screen.slice(-lines(args.lines)) };
      },
    },
    thebird_run: {
      description: 'Read the latest run snapshot: busy state, current command, cwd, last exit code, engine states and gm status (read-only).',
      run() {
        if (latest === null) return { updatedAt: null, current: false, stale: true, ageMs: null };
        const base = { ...(latest.run ?? {}), updatedAt: latest.updatedAt, ...fresh() };
        return latest.gm === undefined ? base : { ...base, gm: latest.gm };
      },
    },
    thebird_ports: {
      description: 'List the apps and open ports that the Node app supervisor reports (read-only).',
      run: async () => ({ apps: await ports() }),
    },
  };
  return {
    tools,
    server: mcpServer({ info: { name: 'thebird', version: '0.2.0' }, tools }),
    store(value) {
      latest = { ...Object.fromEntries(SNAPSHOT_KEYS.filter((key) => typeof value[key] === 'object').map((key) => [key, value[key]])), updatedAt: now() };
    },
    get latest() {
      return latest;
    },
  };
};

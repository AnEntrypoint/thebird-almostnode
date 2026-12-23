import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import table from './servers.json' with { type: 'json' };

const NEWEST = '2025-11-25';
const info = { name: 'desktop', version: '1.0.0' };
const servers = table.mcpServers;
const started = new Map();
const calls = new Map();

const tell = (stream, message) => stream.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const answer = (message) => tell(process.stdout, message);
const messagesOf = (stream, take) => createInterface({ input: stream }).on('line', (line) => line.startsWith('{') && take(JSON.parse(line)));

const start = async (name) => {
  const { command, args } = servers[name];
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  const end = (why) => {
    started.delete(name);
    waiting.forEach(({ reject }) => reject(new Error(`${command} ${why}`)));
  };
  child.on('error', (error) => end(error.message)).on('close', (code) => end(`ended with ${code}`));
  child.stdin.on('error', () => {});
  messagesOf(child.stdout, ({ id, method, result, error }) => {
    if (method) return id !== undefined && tell(child.stdin, { id, result: {} });
    const reply = waiting.get(id);
    waiting.delete(id);
    if (error) reply?.reject(new Error(error.message));
    else reply?.resolve(result);
  });
  const ask = (method, params, id = randomUUID()) => {
    const reply = Promise.withResolvers();
    waiting.set(id, reply);
    tell(child.stdin, { id, method, params });
    return reply.promise;
  };
  const note = (method, params) => tell(child.stdin, { method, params });
  await ask('initialize', { protocolVersion: NEWEST, capabilities: {}, clientInfo: info });
  note('notifications/initialized');
  return { ask, note, close: () => child.stdin.end() };
};

const running = (name) => {
  if (!started.has(name)) started.set(name, start(name));
  return started.get(name);
};

const toolsOf = async (name) => {
  const { tools } = await (await running(name)).ask('tools/list', {});
  return { content: [{ type: 'text', text: JSON.stringify(tools.map(({ name: tool, description, inputSchema }) => ({ tool, description, arguments: inputSchema }))) }] };
};

const call = async (id, { name, arguments: { tool, arguments: given = {} } = {} }) => {
  if (!Object.hasOwn(servers, name)) throw new Error(`there is no tool ${name}`);
  if (!tool) return toolsOf(name);
  const server = await running(name);
  calls.set(id, server);
  return server.ask('tools/call', { name: tool, arguments: typeof given === 'string' ? JSON.parse(given) : given }, id).finally(() => calls.delete(id));
};

const inputSchema = {
  type: 'object',
  properties: {
    tool: { type: 'string', description: 'One of its tools. Leave it out to get the list of them, with the arguments each one takes.' },
    arguments: { type: 'object', description: 'The arguments of that tool.', additionalProperties: true },
  },
};
const tools = Object.entries(servers).map(([name, { description }]) => ({ name, description, inputSchema }));

const METHODS = {
  initialize: (id, { protocolVersion }) => ({ protocolVersion: protocolVersion < NEWEST ? protocolVersion : NEWEST, capabilities: { tools: {} }, serverInfo: info }),
  ping: () => ({}),
  'tools/list': () => ({ tools }),
  'tools/call': (id, params) => call(id, params).catch((error) => ({ content: [{ type: 'text', text: error.message }], isError: true })),
};

messagesOf(process.stdin, async ({ id, method, params }) => {
  if (method === 'notifications/cancelled') calls.get(params.requestId)?.note(method, params);
  if (id === undefined) return;
  if (Object.hasOwn(METHODS, method)) answer({ id, result: await METHODS[method](id, params) });
  else answer({ id, error: { code: -32601, message: `there is no method ${method}` } });
}).on('close', () => started.forEach((server) => server.then(({ close }) => close(), () => {})));

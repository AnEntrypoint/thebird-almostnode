import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..');
const agents = join(root, '.thebird', 'guest', 'mcp', 'agents.js');

const PROGRAM = `
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
const log = (line) => appendFileSync('log', line + '\\n');
log('start');
console.log('a greeting that is not JSON');
const send = (message) => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }));
const schema = { type: 'object', properties: { size: { type: 'number' } }, required: ['size'] };
const TOOLS = {
  picture: ({ size }) => ({ content: [{ type: 'image', data: 'A'.repeat(size), mimeType: 'image/png' }, { type: 'text', text: 'done' }] }),
  refuse: () => { throw new Error('not this one'); },
  wait: () => undefined,
  die: () => process.exit(3),
};
createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return log(method + ' ' + JSON.stringify(params ?? null));
  if (method === 'initialize') return send({ id, result: { protocolVersion: params.protocolVersion, capabilities: {}, serverInfo: {} } });
  if (method === 'tools/list') return send({ id, result: { tools: Object.keys(TOOLS).map((name) => ({ name, description: name + ' it', inputSchema: schema })) } });
  try {
    const result = TOOLS[params.name](params.arguments);
    if (result) send({ id, result });
  } catch (error) {
    send({ id, error: { code: -32000, message: error.message } });
  }
}).on('close', () => log('end'));
`;

const folder = () => mkdtempSync(join(tmpdir(), 'mcp-'));

const connect = async (t) => {
  const work = folder();
  cpSync(join(root, 'guest', 'mcp', 'serve.js'), join(work, 'serve.mjs'));
  writeFileSync(join(work, 'program.mjs'), PROGRAM);
  writeFileSync(join(work, 'servers.json'), JSON.stringify({ mcpServers: {
    paint: { command: process.execPath, args: ['program.mjs'], description: 'Paints.' },
    gone: { command: './no-such-program', args: [], description: 'Is not installed.' },
  } }));
  const child = spawn(process.execPath, ['serve.mjs'], { cwd: work, stdio: ['pipe', 'pipe', 'inherit'] });
  const ended = new Promise((resolve) => { child.on('close', resolve); });
  const end = () => {
    child.stdin.end();
    return ended;
  };
  t.after(() => end().then(() => rmSync(work, { recursive: true })));
  const waiting = new Map();
  createInterface({ input: child.stdout }).on('line', (line) => {
    const { id, ...answer } = JSON.parse(line);
    waiting.get(id).resolve(answer);
  });
  const note = (method, params) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  const ask = (method, params, id = waiting.size + 1) => {
    waiting.set(id, Promise.withResolvers());
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return waiting.get(id).promise;
  };
  const use = (name, args, id) => ask('tools/call', { name, arguments: args }, id).then(({ result }) => result);
  const log = () => existsSync(join(work, 'log')) ? readFileSync(join(work, 'log'), 'utf8').trim().split('\n') : [];
  return { ask, note, use, log, end };
};

test('the server has one tool for each program, and starts a program once, when it is first used', async (t) => {
  const { ask, use, log, end } = await connect(t);
  const { result: hello } = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(hello.protocolVersion, '2025-06-18');
  assert.equal((await ask('initialize', { protocolVersion: '2099-01-01' })).result.protocolVersion, '2025-11-25');
  const { result: { tools } } = await ask('tools/list', {});
  assert.deepEqual(tools.map(({ name, description }) => [name, description]), [['paint', 'Paints.'], ['gone', 'Is not installed.']]);
  assert.deepEqual(log(), []);

  const [list, picture] = await Promise.all([use('paint', {}), use('paint', { tool: 'picture', arguments: { size: 200_000 } })]);
  assert.deepEqual(JSON.parse(list.content[0].text)[0], { tool: 'picture', description: 'picture it', arguments: { type: 'object', properties: { size: { type: 'number' } }, required: ['size'] } });
  assert.deepEqual([picture.content[0].type, picture.content[0].data.length], ['image', 200_000]);
  assert.equal((await use('paint', { tool: 'picture', arguments: '{"size":3}' })).content[0].data, 'AAA');
  assert.deepEqual(log(), ['start', 'notifications/initialized null']);

  assert.equal(await end(), 0);
  assert.equal(log().at(-1), 'end');
});

test('what goes wrong in a program is an answer, and the program starts again', async (t) => {
  const { ask, note, use, log } = await connect(t);
  const refused = async (name, args) => {
    const { isError, content } = await use(name, args);
    assert.equal(isError, true);
    return content[0].text;
  };
  assert.equal(await refused('paint', { tool: 'refuse' }), 'not this one');
  assert.equal(await refused('nothing', { tool: 'x' }), 'there is no tool nothing');
  assert.match(await refused('gone', {}), /no-such-program.*ENOENT/);
  assert.match(await refused('paint', { tool: 'picture', arguments: '{' }), /JSON/);
  assert.match((await ask('prompts/list', {})).error.message, /prompts\/list/);

  use('paint', { tool: 'wait' }, 'slow');
  await use('paint', {});
  note('notifications/cancelled', { requestId: 'slow', reason: 'enough' });
  await use('paint', {});
  assert.equal(log().at(-1), 'notifications/cancelled {"requestId":"slow","reason":"enough"}');

  assert.match(await refused('paint', { tool: 'die' }), /ended with 3/);
  assert.equal((await use('paint', { tool: 'picture', arguments: { size: 1 } })).content[0].data, 'A');
  assert.equal(log().filter((line) => line === 'start').length, 2);
});

test('every agent finds the server, keeps its settings, and stays without it when the person takes it out', async (t) => {
  const home = folder();
  t.after(() => rmSync(home, { recursive: true }));
  const enter = async () => {
    const child = spawn(process.execPath, [agents], { env: { ...process.env, HOME: home, XDG_CONFIG_HOME: '' }, stdio: 'inherit' });
    assert.equal(await new Promise((resolve) => { child.on('close', resolve); }), 0);
  };
  const read = (path) => readFileSync(join(home, path), 'utf8');
  writeFileSync(join(home, '.claude.json'), '{"theme":"dark","mcpServers":{"mine":{"command":"x"}}}');
  await enter();
  const claude = JSON.parse(read('.claude.json'));
  assert.deepEqual(claude, { theme: 'dark', mcpServers: { mine: { command: 'x' }, desktop: { command: 'desktop-mcp', args: [] } } });
  for (const path of ['.codex/config.toml', '.config/opencode/opencode.jsonc', '.copilot/mcp-config.json', '.cursor/mcp.json', '.fx/mcp.json', '.gemini/settings.json']) assert.match(read(path), /desktop-mcp/, path);

  delete claude.mcpServers.desktop;
  writeFileSync(join(home, '.claude.json'), JSON.stringify(claude));
  mkdirSync(join(home, '.config', 'goose'));
  writeFileSync(join(home, '.config', 'goose', 'config.yaml'), 'GOOSE_MODEL: mine # my choice\n');
  await enter();
  assert.deepEqual(JSON.parse(read('.claude.json')), claude);
  assert.match(read('.config/goose/config.yaml'), /^GOOSE_MODEL: mine # my choice\n[^]*desktop-mcp/);
});

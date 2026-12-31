import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFreefall } from 'gm-lib/node/freefall';
import WebSocket from 'ws';
import { encodeJpeg } from '../web/vendor/freefall-deps/freefall-deps.js';

const cli = fileURLToPath(new URL('../bin/thebird-freefall.js', import.meta.url));

const freePort = () => new Promise((resolve) => {
  const server = createServer();
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const screen = (shade) => {
  const width = 320;
  const height = 200;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([shade, (i / 4) % 251, 200, 255], i);
  return { width, height, jpeg: encodeJpeg({ data, width, height }, 80).data };
};

const media = (seq, payload) => {
  const bytes = Buffer.alloc(13 + payload.length);
  bytes.writeUInt8(1, 0);
  bytes.writeDoubleBE(performance.now() / 1000, 1);
  bytes.writeUInt32BE(seq, 9);
  bytes.set(payload, 13);
  return bytes;
};

const startBrain = async (t, { provider = 'fake:demo', env = {}, config } = {}) => {
  const home = mkdtempSync(join(tmpdir(), 'thebird-brain-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const port = await freePort();
  const flags = ['--port', String(port), '--provider', provider, '--decider', config ? `structured:${provider}` : 'local'];
  if (config) {
    writeFileSync(join(home, 'config.toml'), config);
    flags.push('--config', join(home, 'config.toml'));
  }
  const child = spawn(process.execPath, [cli, 'serve', ...flags], { env: { PATH: process.env.PATH, HOME: home, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill('SIGKILL'));
  let said = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => (said += chunk));
  const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve(signal ?? code)));
  await new Promise((resolve, reject) => {
    const look = () => said.includes('brain listening on') && resolve();
    child.stdout.on('data', look);
    exited.then((code) => reject(new Error(`the brain ended with ${code}: ${said}`)));
  });
  return { child, home, port, exited, said: () => said };
};

const client = async (port, { mode = 'dry-run', shade = () => 40 } = {}) => {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/v1/session`);
  const events = [];
  let wake = () => {};
  let session = null;
  const emit = (type, data) => socket.send(JSON.stringify({ type, id: crypto.randomUUID(), session, ts: performance.now() / 1000, data }));
  socket.on('message', (data, binary) => {
    if (!binary) {
      const event = JSON.parse(data.toString());
      events.push(event);
      if (event.type === 'ax.query' && mode === 'background') {
        const { query_id, after_cmd } = event.data;
        emit('ax.result', { query_id, app: 'Test', frame: [320, 200], elements: [], focus: { role: 'button', title: 'Save', bundle: 'test', keys_bundle: 'test', ...(after_cmd && { after_cmd }) } });
      }
    }
    wake();
  });
  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  let read = 0;
  const next = async (...types) => {
    for (;;) {
      while (read < events.length) {
        const event = events[read++];
        if (types.includes(event.type)) return types.length > 1 ? event : event.data;
      }
      await new Promise((resolve) => (wake = resolve));
    }
  };
  let seq = 0;
  const look = () => {
    const shot = screen(shade());
    seq += 1;
    socket.send(media(seq, shot.jpeg));
    emit('media.frame.meta', { seq, width: shot.width, height: shot.height, display: 1, scale: 1, captured: performance.now() / 1000 });
    emit('ax.elements', { table: `t-${seq}`, frame_seq: seq, frame: [shot.width, shot.height], app: 'Test', elements: [{ n: 1, role: 'button', title: 'Save', x: 10, y: 10, w: 80, h: 24 }], truncated: false });
  };
  emit('session.create', { client: 'test', platform: 'linux', mode, modes: ['dry-run', 'background'], displays: [{ id: 1, width_pt: 320, height_pt: 200, scale: 1, origin: [0, 0] }], input_backend: 'dom', capabilities: ['ax.elements', 'ax.query', 'ax.focus', 'ax.hit'], capture: 'screen', confirmations: true });
  session = (await next('session.created')).session;
  return { socket, next, emit, look, events };
};

const stopped = async (brain) => {
  brain.child.kill('SIGTERM');
  assert.equal(await brain.exited, 0, brain.said());
  assert.equal(existsSync(join(brain.home, '.freefall', `control-${brain.port}.sock`)), false);
};

test('the brain runs under node, serves its app and answers on the control socket', { timeout: 60000 }, async (t) => {
  const brain = await startBrain(t);
  const app = await client(brain.port);
  t.after(() => app.socket.terminate());
  app.look();
  const control = createFreefall({ home: brain.home, port: brain.port, clientMs: 0 });
  assert.deepEqual(await control('tasks'), await control('tasks'));
  const seen = await control('observe');
  assert.ok(seen.jpeg.length > 100, brain.said());
  assert.ok(seen.elements.some((line) => line.includes('Save')), JSON.stringify(seen.elements));
  app.emit('input.text.append', { text: 'hi' });
  const planned = [];
  while (!planned.some((command) => command.line.startsWith('done '))) {
    const { cmds } = await app.next('computer.commands');
    planned.push(...cmds);
    app.emit('computer.command.results', { results: cmds.map(({ cmd_id, line }) => ({ cmd_id, ok: true, observed: { via: 'dry-run', planned: [line] }, at: performance.now() / 1000 })) });
    app.look();
  }
  assert.ok(planned.every((command) => command.mode === 'dry-run'), JSON.stringify(planned));
  assert.deepEqual(planned.map((command) => command.line.split(' ')[0]), ['say', 'move', 'click', 'type', 'done']);
  await stopped(brain);
});

const judged = (messages) => {
  if (!messages[0].content.startsWith('Evaluate each question')) return null;
  const said = messages.at(-1).content;
  const { questions } = JSON.parse(typeof said === 'string' ? said : said.find((part) => part.type === 'text').text);
  return JSON.stringify({ answers: questions.map(({ name, type, options }) => ({ name, type, ...(type === 'predicate' && { probability: name.includes('done') ? 0.99 : 0.01 }), ...(type === 'choice' && { choice: options[0], probabilities: Object.fromEntries(options.map((option, i) => [option, i ? 0 : 1])) }), ...(type === 'score' && { score: 0 }) })) });
};

const scriptedModel = async (t, lines) => {
  let asked = 0;
  const server = createHttpServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const { messages } = JSON.parse(body);
      const answered = judged(messages);
      const content = answered ?? lines[Math.min(asked++, lines.length - 1)];
      const chunk = (choice, extra) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', choices: [{ index: 0, ...choice }], ...extra })}\n\n`;
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      response.end(`${chunk({ delta: { role: 'assistant', content: `${content}\n` }, finish_reason: null })}${chunk({ delta: {}, finish_reason: 'stop' }, { usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}data: [DONE]\n\n`);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}/v1`;
};

test('a task that acts takes the acting lock, checks its effect and finishes', { timeout: 60000 }, async (t) => {
  const base = await scriptedModel(t, ['press #1', 'done "saved"']);
  const brain = await startBrain(t, { provider: 'openai-compatible:scripted', env: { OPENAI_COMPATIBLE_API_KEY: 'unused' }, config: `[base_urls]\nopenai-compatible = "${base}"\n` });
  let pressed = false;
  const app = await client(brain.port, { mode: 'background', shade: () => (pressed ? 220 : 40) });
  t.after(() => app.socket.terminate());
  app.look();
  app.emit('input.text.append', { text: 'Click the Save button.' });
  const planned = [];
  let task = { state: 'active' };
  while (task.state === 'active') {
    const { type, data } = await app.next('computer.commands', 'task.updated');
    if (type === 'task.updated') {
      task = data;
      continue;
    }
    planned.push(...data.cmds);
    if (data.cmds.some((command) => command.line.startsWith('press '))) pressed = true;
    app.emit('computer.command.results', { results: data.cmds.map(({ cmd_id }) => ({ cmd_id, ok: true, at: performance.now() / 1000 })) });
    app.look();
  }
  assert.equal(task.state, 'done', `${JSON.stringify(task)} ${brain.said()}`);
  assert.equal(planned[0].line, 'press #1');
  assert.ok(planned.every((command) => command.mode === 'background'), JSON.stringify(planned));
  assert.doesNotMatch(brain.said(), /failed|Error/);
  await stopped(brain);
  assert.deepEqual(readdirSync(join(brain.home, '.freefall')).filter((name) => name.includes('.held')), []);
});

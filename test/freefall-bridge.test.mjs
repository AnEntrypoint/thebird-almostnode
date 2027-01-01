import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { boot, configure, connect, disconnect, receive } from '../web/freefall-bridge.js';
import { encodeJpeg } from '../web/vendor/freefall-deps/freefall-deps.js';

const picture = (shade) => {
  const width = 320;
  const height = 200;
  const data = new Uint8Array(width * height * 4).fill(shade);
  return { width, height, jpeg: encodeJpeg({ data, width, height }, 80).data };
};

const media = (seq, payload) => {
  const bytes = Buffer.alloc(13 + payload.length);
  bytes.writeUInt8(1, 0);
  bytes.writeDoubleBE(performance.now() / 1000, 1);
  bytes.writeUInt32BE(seq, 9);
  bytes.set(payload, 13);
  return new Uint8Array(bytes);
};

const judged = (messages) => {
  if (!messages[0].content.startsWith('Evaluate each question')) return null;
  const said = messages.at(-1).content;
  const { questions } = JSON.parse(typeof said === 'string' ? said : said.find((part) => part.type === 'text').text);
  return JSON.stringify({ answers: questions.map(({ name, type, options }) => ({ name, type, ...(type === 'predicate' && { probability: name.includes('done') ? 0.99 : 0.01 }), ...(type === 'choice' && { choice: options[0], probabilities: Object.fromEntries(options.map((option, i) => [option, i ? 0 : 1])) }), ...(type === 'score' && { score: 0 }) })) });
};

const reasoningModel = async (t, lines) => {
  const planned = [];
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const asked = JSON.parse(body);
      const answered = judged(asked.messages);
      const content = answered ?? lines[Math.min(planned.push(asked) - 1, lines.length - 1)];
      const chunk = (choice) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', choices: [{ index: 0, ...choice }] })}\n\n`;
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      response.end(`${chunk({ delta: { role: 'assistant', reasoning: 'thinking' }, finish_reason: null })}${content ? chunk({ delta: { content: `${content}\n` }, finish_reason: null }) : ''}${chunk({ delta: {}, finish_reason: 'stop' })}data: [DONE]\n\n`);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { base: `http://127.0.0.1:${server.address().port}/v1`, planned };
};

test('the page brain gives a reasoning model room and asks again after a reply with no text', { timeout: 60000 }, async (t) => {
  const model = await reasoningModel(t, ['', 'press #1', 'done "saved"']);
  await boot({ wasmBinary: readFileSync(new URL('../web/vendor/sqlite/sql-wasm.wasm', import.meta.url)) });
  configure({ provider: 'Scripted', baseUrl: model.base, model: 'scripted', apiKey: 'unused' });
  const events = [];
  let wake = () => {};
  connect((text) => {
    events.push(JSON.parse(text));
    wake();
  }, () => wake());
  t.after(() => disconnect());
  let session = null;
  const emit = (type, data) => receive(JSON.stringify({ type, id: crypto.randomUUID(), session, ts: performance.now() / 1000, data }));
  let read = 0;
  const next = async (...types) => {
    for (;;) {
      while (read < events.length) {
        const event = events[read++];
        if (types.includes(event.type)) return event;
      }
      await new Promise((resolve) => (wake = resolve));
    }
  };
  let seq = 0;
  let pressed = false;
  const look = () => {
    const shot = picture(pressed ? 220 : 40);
    seq += 1;
    receive(media(seq, shot.jpeg).buffer);
    emit('media.frame.meta', { seq, width: shot.width, height: shot.height, display: 1, scale: 1, captured: performance.now() / 1000 });
    emit('ax.elements', { table: `t-${seq}`, frame_seq: seq, frame: [shot.width, shot.height], app: 'Test', elements: [{ n: 1, role: 'button', title: pressed ? 'Saved' : 'Save', x: 10, y: 10, w: 80, h: 24 }], truncated: false });
  };
  emit('session.create', { client: 'test', platform: 'linux', mode: 'background', modes: ['dry-run', 'background'], displays: [{ id: 1, width_pt: 320, height_pt: 200, scale: 1, origin: [0, 0] }], input_backend: 'dom', capabilities: ['ax.elements', 'ax.query', 'ax.focus', 'ax.hit'], capture: 'screen', confirmations: true });
  session = (await next('session.created')).data.session;
  look();
  emit('input.text.append', { text: 'Click the Save button.' });
  const commands = [];
  let task = { state: 'active' };
  while (task.state === 'active') {
    const { type, data } = await next('computer.commands', 'task.updated', 'ax.query');
    if (type === 'task.updated') task = data;
    else if (type === 'ax.query') emit('ax.result', { query_id: data.query_id, app: 'Test', frame: [320, 200], elements: [], focus: { role: 'button', title: 'Save', bundle: 'test', keys_bundle: 'test', ...(data.after_cmd && { after_cmd: data.after_cmd }) } });
    else {
      commands.push(...data.cmds);
      if (data.cmds.some((command) => command.line.startsWith('press '))) pressed = true;
      emit('computer.command.results', { results: data.cmds.map(({ cmd_id }) => ({ cmd_id, ok: true, at: performance.now() / 1000 })) });
      look();
    }
  }
  assert.equal(task.state, 'done', JSON.stringify(task));
  assert.equal(commands[0].line, 'press #1');
  assert.equal(model.planned[0].max_tokens, 8000);
  assert.deepEqual(model.planned[1].messages, model.planned[0].messages);
});

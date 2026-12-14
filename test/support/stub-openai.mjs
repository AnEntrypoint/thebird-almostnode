import { createServer } from 'node:http';

export const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

const contentText = (content) => (typeof content === 'string' ? content : Array.isArray(content) ? content.map((part) => part?.text ?? '').join('') : '');

const frame = (value) => `data: ${JSON.stringify(value)}\n\n`;

const chunk = (delta, finish = null) => ({ id: 'chatcmpl-stub', object: 'chat.completion.chunk', created: 0, model: 'stub', choices: [{ index: 0, delta, finish_reason: finish }] });

const usageFrame = (usage) => ({ id: 'chatcmpl-stub', object: 'chat.completion.chunk', created: 0, model: 'stub', choices: [], usage });

export const framesFor = (reply) => {
  const frames = framesBody(reply);
  if (reply.usage) frames.push(usageFrame(reply.usage));
  return frames;
};

const framesBody = (reply) => {
  if (reply.toolCalls?.length) {
    const frames = [chunk({ role: 'assistant', content: reply.text ?? null })];
    reply.toolCalls.forEach((call, index) => {
      const args = JSON.stringify(call.args ?? {});
      frames.push(chunk({ tool_calls: [{ index, id: call.id ?? `call_stub_${index + 1}`, type: 'function', function: { name: call.name, arguments: '' } }] }));
      for (let at = 0; at < args.length; at += 24) frames.push(chunk({ tool_calls: [{ index, function: { arguments: args.slice(at, at + 24) } }] }));
    });
    frames.push(chunk({}, 'tool_calls'));
    return frames;
  }
  const text = reply.text ?? '';
  const frames = [chunk({ role: 'assistant', content: '' })];
  for (let at = 0; at < text.length; at += 12) frames.push(chunk({ content: text.slice(at, at + 12) }));
  frames.push(chunk({}, 'stop'));
  return frames;
};

export function startStubOpenAi({ host = '127.0.0.1', respond } = {}) {
  const requests = [];
  const server = createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      return res.end();
    }
    if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) {
      res.writeHead(404, CORS_HEADERS);
      return res.end();
    }
    let body = '';
    req.on('data', (part) => {
      body += part;
    });
    req.on('end', () => {
      let request = {};
      try {
        request = JSON.parse(body);
      } catch {
        request = {};
      }
      const messages = Array.isArray(request.messages) ? request.messages : [];
      const view = messages.map((message) => ({ role: message?.role ?? '', text: contentText(message?.content), toolCalls: message?.tool_calls ?? [] }));
      const record = { authorization: req.headers.authorization ?? '', model: request.model, tools: (request.tools ?? []).map((tool) => tool.function?.name), messages: view };
      requests.push(record);
      const reply = respond(record, requests.length) ?? { text: 'ok' };
      res.writeHead(200, { ...CORS_HEADERS, 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      for (const value of framesFor(reply)) res.write(frame(value));
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });
  return new Promise((resolve) => {
    server.listen(0, host, () => resolve({ port: server.address().port, requests, close: () => new Promise((done) => server.close(done)) }));
  });
}

import { createServer } from 'node:http';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const PIECES = 6;

const textOf = (message) => (typeof message.content === 'string' ? message.content : (message.content ?? []).map((part) => part.text ?? '').join(' '));

const plan = ({ messages, tools = [] }) => {
  if (!tools.length) return { text: 'A stand-in title' };
  const users = messages.filter((message) => message.role === 'user');
  const asked = textOf(users.at(-1));
  const results = messages.slice(messages.lastIndexOf(users.at(-1))).filter((message) => message.role === 'tool');
  const call = /(RUN|WRITE|READ|EDIT|GREP|GLOB)<([\s\S]*?)>/.exec(asked);
  if (call && !results.length) {
    const [, kind, detail] = call;
    if (kind === 'RUN') return { tool: 'shell', args: { command: detail } };
    if (kind === 'READ') return { tool: 'read', args: { path: detail, filePath: detail } };
    if (kind === 'GREP' || kind === 'GLOB') return { tool: kind.toLowerCase(), args: { pattern: detail } };
    if (kind === 'EDIT') {
      const [path, oldString, newString] = detail.split('|');
      return { tool: 'edit', args: { path, oldString, newString } };
    }
    const [path, ...content] = detail.split('|');
    return { tool: 'write', args: { path, filePath: path, content: content.join('|') } };
  }
  if (call) return { text: `The tool answered: ${textOf(results.at(-1)).slice(0, 400)}` };
  return { text: `You said: ${asked.slice(0, 200)} (turn ${users.length})`, pause: Number(/SLOW<(\d+)>/.exec(asked)?.[1] ?? 10) };
};

export const standInModel = async () => {
  const requests = [];
  const server = createServer(async (request, response) => {
    if (request.method === 'OPTIONS') return response.writeHead(204, CORS).end();
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    if (!request.url.endsWith('/chat/completions')) return response.writeHead(404, CORS).end('not a stand-in path');
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const answer = plan(body);
    requests.push({ authorization: request.headers.authorization, model: body.model, tools: (body.tools ?? []).map((tool) => tool.function.name), answer });
    response.writeHead(200, { ...CORS, 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    const send = (delta, finish = null) => response.write(`data: ${JSON.stringify({ id: 'stand-in', object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    if (answer.tool) {
      send({ role: 'assistant', tool_calls: [{ index: 0, id: `call_${requests.length}`, type: 'function', function: { name: answer.tool, arguments: JSON.stringify(answer.args) } }] });
      send({}, 'tool_calls');
    } else {
      const size = Math.ceil(answer.text.length / PIECES) || 1;
      for (let at = 0; at < answer.text.length; at += size) {
        send({ role: 'assistant', content: answer.text.slice(at, at + size) });
        await new Promise((resolve) => setTimeout(resolve, answer.pause ?? 10));
      }
      send({}, 'stop');
    }
    response.end('data: [DONE]\n\n');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/v1`,
    requests,
    close() {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
};

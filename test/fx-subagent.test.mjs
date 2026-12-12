import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= globalThis;

const { createAgentTool, PROFILES, visibleTools } = await import('../web/fx-subagent.js');
const { createFxHostTools } = await import('../web/fx-host-tools.js');
const { fsOp } = await import('../web/fx-fs-ops.js');

const sse = (frames) => new Response(new ReadableStream({
  start(controller) {
    const encoder = new TextEncoder();
    for (const frame of frames) controller.enqueue(encoder.encode(`data: ${typeof frame === 'string' ? frame : JSON.stringify(frame)}\n\n`));
    controller.close();
  },
}), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const chunk = (delta, finish = null) => ({ choices: [{ index: 0, delta, finish_reason: finish }] });
const say = (text) => sse([chunk({ role: 'assistant', content: text }), chunk({}, 'stop'), '[DONE]']);
const call = (name, args, id = 'call_1') => sse([
  chunk({ role: 'assistant', content: null, tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }),
  chunk({}, 'tool_calls'),
  '[DONE]',
]);

const scripted = (replies) => {
  const requests = [];
  return { requests, fetch: async (url, init) => {
    requests.push(JSON.parse(init.body));
    return replies[Math.min(requests.length - 1, replies.length - 1)];
  } };
};

const setup = (replies, extra = {}) => {
  const llm = scripted(replies);
  const host = { fsOp: async (payload) => fsOp(payload), bash: async () => ({ output: 'hi\n', exitCode: 0 }), ask: async () => 'blue' };
  const tools = createFxHostTools(host);
  const delivered = [];
  const agent = createAgentTool({
    host,
    rootTools: () => tools,
    engineOptions: (model) => ({ model: model ?? 'root-model', provider: { name: 'test', baseUrl: 'https://llm.example.com/v1' }, fetch: llm.fetch }),
    deliver: (text) => delivered.push(text),
    ...extra,
  });
  return { agent, llm, tools, delivered };
};

const refusal = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return JSON.parse(error.message);
  }
  return assert.fail('expected a refusal');
};

test('Agent decodes its fields with gmfx codes and wording', async () => {
  const { agent } = setup([say('x')]);
  assert.deepEqual(await refusal(agent.execute({ prompt: 'p' }, {})), { ok: false, result: 'Agent needs prompt and description.', error_code: 'missing_field' });
  assert.equal((await refusal(agent.execute({ prompt: 'p', description: 'd', extra: 1 }, {}))).error_code, 'unknown_field');
  assert.equal((await refusal(agent.execute({ prompt: 3, description: 'd' }, {}))).error_code, 'invalid_field_type');
  assert.deepEqual(await refusal(agent.execute({ prompt: 'p', description: 'd', fork: true }, {})), { ok: false, result: 'fork is disabled: the subagent_fork experimental flag is off.', error_code: 'unsupported_fork' });
  assert.deepEqual(await refusal(agent.execute({ prompt: 'p', description: 'd', resume: 'agent-x', subagent_type: 'plan' }, {})), { ok: false, result: 'Cannot set subagent_type when resuming an existing agent. Resume by agent id only.', error_code: 'resume_with_subagent_type' });
});

test('a created agent gets only run_code, and its catalog follows its profile', async () => {
  const { agent, llm } = setup([say('done: report')]);
  const out = JSON.parse(await agent.execute({ prompt: 'look around', description: 'look around', subagent_type: 'Explore' }, { executionId: 'Call_7-x' }));
  assert.equal(out.ok, true);
  assert.equal(out.result, 'done: report');
  assert.equal(out.agent, 'agent-call7x');
  const request = llm.requests[0];
  assert.deepEqual(request.tools.map((tool) => tool.function.name), ['run_code']);
  const description = request.tools[0].function.description;
  assert.match(description, /read_file, glob_files, grep_files, Bash/);
  assert.doesNotMatch(description, /edit_file|write_file|Agent|AskUserQuestion|fs_write/);
  assert.match(request.messages[0].content, /You are a subagent; the main agent is your caller/);
  assert.match(request.messages[0].content, /codebase exploration specialist/);
});

test('the coder profile reaches every tool and host verb except the withheld ones', async () => {
  const { agent, llm, tools } = setup([say('ok')]);
  await agent.execute({ prompt: 'edit', description: 'edit things' }, {});
  const description = llm.requests[0].tools[0].function.description;
  for (const name of ['edit_file', 'write_file', 'Bash', 'thebird_pane', 'fs_write']) assert.match(description, new RegExp(name));
  assert.doesNotMatch(description, /AskUserQuestion|Agent,/);
  assert.deepEqual(visibleTools(PROFILES.plan, tools).map((tool) => tool.name), ['read_file', 'glob_files', 'grep_files', 'thebird_pane', 'thebird_ports']);
});

test('a subagent drives the root tools through run_code and returns its last message', async () => {
  const body = 'return await fx.fs_exists({ path: "/workspace/nope-subagent" })';
  const { agent, llm } = setup([call('run_code', { body }), say('the file is absent')]);
  const out = JSON.parse(await agent.execute({ prompt: 'check', description: 'check a file' }, { executionId: 'a1' }));
  assert.equal(out.result, 'the file is absent');
  const toolMessage = llm.requests[1].messages.find((message) => message.role === 'tool');
  assert.equal(JSON.parse(toolMessage.content).value.exists, false);
});

test('resume continues the same conversation, and background delivers the report later', async () => {
  const { agent, llm, delivered } = setup([say('first'), say('second'), say('background report')]);
  const first = JSON.parse(await agent.execute({ prompt: 'one', description: 'one' }, { executionId: 'r1' }));
  const second = JSON.parse(await agent.execute({ prompt: 'two', description: 'two', resume: first.agent }, { executionId: 'r2' }));
  assert.equal(second.result, 'second');
  assert.equal(llm.requests[1].messages.filter((message) => message.role === 'user').length, 2);
  assert.deepEqual(await refusal(agent.execute({ prompt: 'x', description: 'x', resume: 'agent-missing' }, {})), { ok: false, result: "no subagent named 'agent-missing'.", error_code: 'unknown_agent' });
  const started = JSON.parse(await agent.execute({ prompt: 'bg', description: 'bg', run_in_background: true }, { executionId: 'b1' }));
  assert.match(started.result, /started in the background/);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(delivered.length, 1);
  assert.match(delivered[0], /<subagent-report name="agent-b1">\nbackground report\n<\/subagent-report>/);
});

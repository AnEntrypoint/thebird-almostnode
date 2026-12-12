import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= globalThis;

const { fsOp } = await import('../web/fx-fs-ops.js');
const { createFxHostTools } = await import('../web/fx-host-tools.js');

const makeHost = (extra = {}) => ({
  fsOp: async (payload) => fsOp(payload),
  bash: async (command) => {
    if (command === 'fail') return { output: 'bad\n', exitCode: 2 };
    if (command === 'big') return { output: `${'a'.repeat(20000)}\n`, exitCode: 0 };
    if (command === 'hang') return new Promise(() => {});
    return { output: 'hi\n', exitCode: 0 };
  },
  ask: async () => 'blue',
  ...extra,
});
const toolsFor = (host) => Object.fromEntries(createFxHostTools(host).map((tool) => [tool.name, tool]));
const failure = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error.message;
  }
  return assert.fail('expected a failure');
};
const question = { question: 'Color?', header: 'Color', options: [{ label: 'red', description: 'r' }, { label: 'blue', description: 'b' }] };

test('Bash returns the gmfx completed envelope and rejects nonzero exits with the same envelope', async () => {
  const t = toolsFor(makeHost());
  const done = JSON.parse(await t.Bash.execute({ command: 'echo hi' }, {}));
  assert.equal(done.state, 'completed');
  assert.equal(done.exit_code, 0);
  assert.equal(done.output_delta, 'hi\n');
  assert.equal(typeof done.duration_ms, 'number');
  const failed = JSON.parse(await failure(t.Bash.execute({ command: 'fail' }, {})));
  assert.equal(failed.state, 'completed');
  assert.equal(failed.exit_code, 2);
  assert.equal(failed.output_delta, 'bad\n');
});

test('Bash keeps the head and tail of output over 16 KiB and reports the original size', async () => {
  const t = toolsFor(makeHost({ bash: async () => ({ output: `${'a'.repeat(10000)}${'b'.repeat(10000)}`, exitCode: 0 }) }));
  const result = JSON.parse(await t.Bash.execute({ command: 'big' }, {}));
  assert.equal(result.original_bytes, 20000);
  assert.equal(result.output_truncated, true);
  assert.ok(Buffer.byteLength(result.output_delta) <= 16 * 1024 + 256);
  assert.ok(result.output_delta.startsWith('a'));
  assert.ok(result.output_delta.endsWith('b'));
});

test('Bash decode failures and refusals use gmfx wording', async () => {
  const t = toolsFor(makeHost());
  assert.equal(await failure(t.Bash.execute({}, {})), 'Bash requires command.');
  assert.equal(await failure(t.Bash.execute({ command: 'x', timeout: 1.5 }, {})), 'Bash arguments must be a JSON object with command and the Bash fields only. Accepted fields: command, cwd, timeout, description, run_in_background, disable_timeout, name.');
  assert.equal(await failure(t.Bash.execute({ command: 'x', timeout: 0 }, {})), 'Bash timeout must be a positive number of seconds.');
  assert.equal(await failure(t.Bash.execute({ command: 'x', run_in_background: true }, {})), 'Bash run_in_background is not available on the thebird page; run the command in the foreground. A server started with node server.js already returns at once and keeps running, so call Bash again with the plain command and check it with curl http://localhost:<port>/.');
});

test('Bash stops at the timeout with a stopped state and cancels the shell', async () => {
  let cancelled = 0;
  const t = toolsFor(makeHost({ cancelBash: () => { cancelled += 1; } }));
  const message = await failure(t.Bash.execute({ command: 'hang', timeout: 1 }, {}));
  const body = JSON.parse(message);
  assert.equal(body.state, 'stopped');
  assert.equal(body.error, 'TimeoutExpired');
  assert.equal(body.cause, 'The command was stopped because it ran past its timeout of 1 s.');
  assert.ok(cancelled >= 1);
});

test('AskUserQuestion returns question and answer pairs and the gmfx sentinels', async () => {
  const t = toolsFor(makeHost());
  assert.equal(await t.AskUserQuestion.execute({ questions: [question] }, {}), JSON.stringify([{ question: 'Color?', answer: 'blue' }]));
  assert.equal(await t.AskUserQuestion.execute({ questions: [] }, {}), '(AskUserQuestion: provide 1 to 4 questions)');
  const skipped = toolsFor(makeHost({ ask: async () => '' }));
  assert.equal(await skipped.AskUserQuestion.execute({ questions: [question] }, {}), '(user cancelled the question)');
  const headless = toolsFor({ fsOp: makeHost().fsOp, bash: makeHost().bash });
  assert.equal(await headless.AskUserQuestion.execute({ questions: [question] }, {}), '(AskUserQuestion is only available in the interactive shell; ask the user freeform instead)');
});

test('run_code returns the gmfx success envelope with console as a string', async () => {
  const t = toolsFor(makeHost());
  assert.equal(await t.run_code.execute({ body: 'return 1+1' }, {}), '{"ok":true,"value":2,"console":"","console_dropped":0}');
  const logged = JSON.parse(await t.run_code.execute({ body: 'console.log("a", 1); return await fx.fs_exists({ path: "nope-rc" })' }, {}));
  assert.deepEqual(logged, { ok: true, value: { ok: true, exists: false }, console: 'a 1\n', console_dropped: 0 });
});

test('run_code failures throw the gmfx failure envelope', async () => {
  const t = toolsFor(makeHost());
  assert.deepEqual(JSON.parse(await failure(t.run_code.execute({ body: 'throw new Error("boom")' }, {}))), { ok: false, error: 'boom', console: '', console_dropped: 0 });
  assert.equal(JSON.parse(await failure(t.run_code.execute({ body: 'return await fx.verbs({ name: "nope" })' }, {}))).error, 'unknown verb: nope');
  assert.equal(JSON.parse(await failure(t.run_code.execute({ body: 'await new Promise(() => {})', deadline_ms: 50 }, {}))).error, 'the body passed its JavaScript deadline of 50 ms');
  assert.equal(await failure(t.run_code.execute({}, {})), 'run_code field "body" is required');
});

test('run_code verbs call the sibling tools as text and host verbs as ok replies', async () => {
  const t = toolsFor(makeHost());
  const body = 'await fx.write_file({ path: "rcv/a.txt", content: "zz" }); const wrote = await fx.fs_stat({ path: "rcv/a.txt" }); const names = await fx.verbs({ names: true }); return { wrote: wrote.ok, hasBash: JSON.stringify(names).includes("Bash") }';
  const result = JSON.parse(await t.run_code.execute({ body }, {}));
  assert.deepEqual(result.value, { wrote: true, hasBash: true });
  assert.match(t.run_code.description, /Verbs: read_file, glob_files, grep_files, edit_file, write_file, Bash, AskUserQuestion/);
});

test('run_code adds the batching notice after three single-verb bodies in a row', async () => {
  const t = toolsFor(makeHost());
  const run = async () => JSON.parse(await t.run_code.execute({ body: 'return await fx.fs_exists({ path: "a" })' }, {}));
  assert.equal((await run()).notice, undefined);
  assert.equal((await run()).notice, undefined);
  assert.equal((await run()).notice, "Three run_code bodies in a row each made one verb call; put a step's independent calls in one body, for example with Promise.all.");
});

test('Bash and run_code have no default time limit: a slow call is waited for', async () => {
  const t = toolsFor(makeHost({ bash: async () => { await new Promise((resolve) => setTimeout(resolve, 80)); return { output: 'slow\n', exitCode: 0 }; } }));
  assert.match(await t.Bash.execute({ command: 'x' }, {}), /slow/);
  assert.equal(JSON.parse(await t.run_code.execute({ body: 'await new Promise((resolve) => setTimeout(resolve, 80)); return 7' }, {})).value, 7);
  assert.match(await t.Bash.execute({ command: 'x', timeout: 5000000 }, {}), /slow/);
});

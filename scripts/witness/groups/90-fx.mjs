import { startFxStubOpenAi } from '../../fx-stub-openai.mjs';
import { check, group, terminal } from '../shared.mjs';

group('fx', async () => {
  const stub = await startFxStubOpenAi({
    respond: (record, count) => (count === 1
      ? { toolCalls: [{ name: 'write_file', args: { path: '/workspace/hello.txt', content: 'from fx\n' } }] }
      : { text: 'wrote the file' }),
  });
  try {
    const initScript = `window.THEBIRD_FX = { apiKey: 'witness-key', model: 'stub', provider: 'custom', baseUrl: 'http://127.0.0.1:${stub.port}/v1' };`;
    const run = await terminal([
      ['run', 'fx -p "make hello"'],
      ['run', 'cat hello.txt'],
      ['run', 'fx sessions'],
    ], { initScript });
    check('fx -p runs one turn against an OpenAI-compatible endpoint, writes a file through its write_file tool and prints the answer', /wrote the file/.test(run.out) && /^from fx$/m.test(run.out), run.out.split('\n').slice(-8).join(' / ').slice(0, 300));
    check('fx sessions lists the turn stored as JSON under /workspace/.fx/sessions', /1 turns\s+make hello/.test(run.out), run.out.split('\n').slice(-3).join(' / ').slice(0, 200));
    const first = stub.requests[0];
    check('fx sends its read_file, write_file, edit_file, glob_files, grep_files and Bash tools with the saved key and model', first && first.authorization === 'Bearer witness-key' && first.model === 'stub' && ['read_file', 'write_file', 'edit_file', 'glob_files', 'grep_files', 'Bash'].every((name) => first.tools.includes(name)), JSON.stringify(first && { authorization: first.authorization, model: first.model, tools: first.tools }));
    const keyless = await terminal([['run', 'fx -p "hello"']]);
    check('fx without a configured provider says so and exits non-zero instead of calling a default host', /not configured: open Settings/.test(keyless.out), keyless.out.split('\n').slice(-3).join(' / ').slice(0, 200));
  } finally {
    await stub.close();
  }
});

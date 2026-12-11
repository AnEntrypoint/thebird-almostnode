import { startPiStubOpenAi } from '../../pi-stub-openai.mjs';
import { check, group, terminal } from '../shared.mjs';

group('pi', async () => {
  const stub = await startPiStubOpenAi({
    respond: (record, count) => (count === 1
      ? { toolCalls: [{ name: 'write', args: { path: '/workspace/hello.txt', content: 'from pi\n' } }] }
      : { text: 'wrote the file' }),
  });
  try {
    const initScript = `window.THEBIRD_PI = { apiKey: 'witness-key', model: 'stub', provider: 'custom', baseUrl: 'http://127.0.0.1:${stub.port}/v1' };`;
    const run = await terminal([
      ['run', 'pi -p "make hello"'],
      ['run', 'cat hello.txt'],
      ['run', 'pi sessions'],
    ], { initScript });
    check('pi -p runs one turn against an OpenAI-compatible endpoint, writes a file through its write tool and prints the answer', /wrote the file/.test(run.out) && /^from pi$/m.test(run.out), run.out.split('\n').slice(-8).join(' / ').slice(0, 300));
    check('pi sessions lists the turn stored as JSON under /workspace/.thebird/pi/sessions', /1 turns\s+make hello/.test(run.out), run.out.split('\n').slice(-3).join(' / ').slice(0, 200));
    const first = stub.requests[0];
    check('pi sends its read, write, edit, ls and bash tools with the saved key and model', first && first.authorization === 'Bearer witness-key' && first.model === 'stub' && ['read', 'write', 'edit', 'ls', 'bash'].every((name) => first.tools.includes(name)), JSON.stringify(first && { authorization: first.authorization, model: first.model, tools: first.tools }));
    const keyless = await terminal([['run', 'pi -p "hello"']]);
    check('pi without a key says so and exits non-zero instead of calling a gateway', /needs an API key/.test(keyless.out), keyless.out.split('\n').slice(-3).join(' / ').slice(0, 200));
  } finally {
    await stub.close();
  }
});

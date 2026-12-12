import { startFxStubOpenAi } from '../../fx-stub-openai.mjs';
import { check, group, terminal } from '../shared.mjs';

group('fx-subagent', async () => {
  const body = "const fs = require('fs'); const made = await fx.write_file({ path: '/workspace/by-child.txt', content: 'from the child\\n' }); fs.appendFileSync('/workspace/by-child.txt', 'and node\\n'); return Object.keys(fx).includes('Agent');";
  const stub = await startFxStubOpenAi({
    respond: (record, count) => {
      if (count === 1) return { toolCalls: [{ id: 'call_agent', name: 'Agent', args: { prompt: 'write the file', description: 'write a file' } }] };
      if (count === 2) return { toolCalls: [{ name: 'run_code', args: { body } }] };
      if (count === 3) return { text: 'child wrote it' };
      return { text: 'the agent said: child wrote it' };
    },
  });
  try {
    const initScript = `window.THEBIRD_FX = { apiKey: 'witness-key', model: 'stub', provider: 'custom', baseUrl: 'http://127.0.0.1:${stub.port}/v1' };`;
    const run = await terminal([
      ['run', 'fx -p "delegate"'],
      ['run', 'cat by-child.txt'],
    ], { initScript });
    const [root, child, childAfter, rootAfter] = stub.requests;
    check('the root fx session advertises Agent beside its direct tools, and a created agent is advertised run_code alone', Boolean(root && child) && root.tools.includes('Agent') && root.tools.includes('write_file') && child.tools.length === 1 && child.tools[0] === 'run_code', JSON.stringify({ root: root?.tools, child: child?.tools }));
    check('the created agent writes through fx.write_file and node fs in the in-page engine, and its handoff reaches the root as the Agent result', /^from the child$/m.test(run.out) && /^and node$/m.test(run.out) && /the agent said: child wrote it/.test(run.out) && /child wrote it/.test(rootAfter?.messages.map((message) => message.text).join('\n') ?? ''), run.out.split('\n').slice(-6).join(' / ').slice(0, 300));
    check('the created agent cannot reach Agent through fx, and its run_code result came back through the engine', /"value":false/.test(childAfter?.messages.map((message) => message.text).join('\n') ?? ''), JSON.stringify(childAfter?.messages.slice(-1)).slice(0, 300));
  } finally {
    await stub.close();
  }
});

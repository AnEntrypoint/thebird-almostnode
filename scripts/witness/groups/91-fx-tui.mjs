import { startFxStubOpenAi } from '../../fx-stub-openai.mjs';
import { check, group, terminal } from '../shared.mjs';

const MARKDOWN = 'Findings:\n- **bold** and `code`\n\n```js\nconst x = 1;\n```\n\nDone.';

group('fx-tui', async () => {
  const stub = await startFxStubOpenAi({
    respond: (record, count) => (count === 1
      ? { text: 'checking', toolCalls: [{ name: 'Bash', args: { command: 'echo gm-tui' } }, { name: 'write_file', args: { path: 'tui.txt', content: 'a\nb\n' } }] }
      : { text: MARKDOWN }),
  });
  const seen = {};
  try {
    const initScript = `window.THEBIRD_FX = { apiKey: 'witness-key', model: 'stub', provider: 'custom', baseUrl: 'http://127.0.0.1:${stub.port}/v1' };`;
    await terminal([], {
      initScript,
      interact: async ({ type, press, evaluate, settle }) => {
        await settle("document.body.dataset.shellMs !== undefined || document.body.dataset.boot === 'ready'", 240000).catch(() => {});
        await type('fx');
        await press('Enter');
        seen.welcome = await settle("globalThis.thebird.text().includes('Run /help for commands')", 120000);
        await type('/mo');
        seen.menu = await settle("globalThis.thebird.text().includes('/model')", 30000);
        for (let at = 0; at < 3; at++) await press('Backspace');
        await type('/status');
        await press('Enter');
        seen.status = await settle("globalThis.thebird.text().includes('messages: 0')", 30000);
        await type('make it');
        await press('Enter');
        seen.turn = await settle("globalThis.thebird.text().includes('Done.')", 60000);
        seen.screen = await evaluate('globalThis.thebird.text()');
      },
    });
  } finally {
    await stub.close();
  }
  const screen = seen.screen ?? '';
  check('bare fx shows the gmfx welcome line and a footer with the model', seen.welcome === true && /full access · stub/.test(screen), screen.split('\n').slice(0, 6).join(' / ').slice(0, 300));
  check('the slash menu lists /model while typing and /status answers in a notice', seen.menu === true && seen.status === true, JSON.stringify({ menu: seen.menu, status: seen.status }));
  check('a turn draws the user card, a tool group summary and rendered markdown without raw markers', seen.turn === true && /┃ make it/.test(screen) && /● 2 tool calls/.test(screen) && /Ran echo gm-tui/.test(screen) && /Wrote tui\.txt \+2/.test(screen) && /• bold and code/.test(screen) && !/\*\*bold\*\*/.test(screen) && /─ js/.test(screen), screen.slice(-600));
});

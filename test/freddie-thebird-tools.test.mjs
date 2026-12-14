import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestView, startProviderServer } from 'gm-lib/testing';

globalThis.window = { location: { origin: 'https://thebird.test' }, addEventListener() {}, removeEventListener() {}, postMessage() {} };

const { thebirdGmTools } = await import('../web/gm-host-tools.js');
const { start } = await import('../web/vendor/freddie/host.js');

const usage = { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 };
const screen = { pane: { rows: 2, cols: 10, lines: ['$ ls', 'a b'], cursor: { row: 1, col: 3 } }, run: { running: false } };
const stable = (text) => JSON.stringify({ ...JSON.parse(text), updatedAt: 0, ageMs: 0 });

test('a Freddie turn reaches the very tool objects gm is given: the Birdman browser answers its install guidance and the pane answers the screen, with the same text', async () => {
  const host = { localState: () => screen, fsOp: async () => ({}), bash: async () => ({ ok: true, exitCode: 0, output: '' }) };
  const tools = thebirdGmTools(host);
  const byName = (name) => tools.find((tool) => tool.name === name);
  const script = [
    ['thebird_browser', { action: 'status' }],
    ['thebird_pane', {}],
    ['thebird_browser', { action: 5 }],
  ];
  const stub = await startProviderServer((_request, index) => (index < script.length ? { usage, tools: [{ name: script[index][0], args: script[index][1] }] } : { usage, text: 'done' }));
  const freddie = await start({ host, tools, gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }) });
  try {
    const turn = await freddie.prompt('look around');
    assert.deepEqual(turn.reason, { kind: 'completed' });
    assert.deepEqual(requestView(stub.requests[0]).tools.filter((name) => name.startsWith('thebird_')), tools.map((tool) => tool.name).sort());
    const results = turn.events.filter((event) => event.type === 'tool/result').map((event) => event.data.message.content[0]).map((result) => ({ isError: result.isError, text: result.content.map((block) => block.text).join('') }));
    assert.equal(results.length, 3);
    const gmBrowser = await byName('thebird_browser').execute({ action: 'status' });
    assert.equal(JSON.parse(gmBrowser).error, 'birdman-unreachable');
    assert.equal(results[0].isError, false);
    assert.equal(results[0].text, gmBrowser);
    assert.equal(stable(results[1].text), stable(await byName('thebird_pane').execute({})));
    assert.equal(results[2].isError, true);
    assert.match(results[2].text, /thebird_browser arguments are invalid: field "action"/);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

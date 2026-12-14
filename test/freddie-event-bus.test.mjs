import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGmSession, gmSettings } from 'gm-lib';
import { requestView, startProviderServer } from 'gm-lib/testing';
import { createNodeHost } from '../sdk/gm/index.js';

globalThis.window = { location: { origin: 'https://thebird.test' }, addEventListener() {}, removeEventListener() {}, postMessage() {} };

const { createPageEventHub } = await import('../web/gm-host.js');
const { start } = await import('../web/vendor/freddie/host.js');

const usage = { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 };
const FOLLOW_UP = /<scheduled-follow-up job="([^"]+)" reason="([^"]+)">\n([^<]*)\n<\/scheduled-follow-up>/;

const SCRIPT = [
  { tools: [{ name: 'events_on', args: { source: 'timer', every: '1s', id: 'short-timer', action: { type: 'prompt', prompt: 'check the tab again' } } }] },
  { text: 'timer set' },
  { tools: [{ name: 'events_on', args: { source: 'birdman', id: 'tab-watch', filter: { type: 'title' }, action: { type: 'prompt', prompt: 'read the tab' } } }] },
  { text: 'timer seen, tab wired' },
  { text: 'tab seen' },
];

const userMessages = (agent) => agent.session.events.filter((event) => event.type === 'user/message');

test('Freddie and gm share one bus: a timer Freddie adds is listed by gm, and each hub event reaches the owning Freddie session as a logged followup that runs a turn', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-event-bus-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const stub = await startProviderServer((_request, index) => ({ usage, ...SCRIPT[index] }));
  t.after(() => stub.close());
  const host = createNodeHost({ root });
  host.eventHub?.stop();
  const notified = [];
  host.notify = (message) => notified.push(message);
  const hub = createPageEventHub(host, { resume: () => null });
  host.eventHub = hub;
  t.after(() => hub.close());
  await hub.bus.on({ id: 'ended', source: 'turn-end', action: { type: 'notify', message: 'a turn finished' } });
  const freddie = await start({ host, gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }) });
  t.after(() => freddie.dispose());

  const first = await freddie.prompt('remind me every second');
  assert.deepEqual(first.reason, { kind: 'completed' });
  const agent = freddie.ctx.get('agents').list()[0];
  assert.deepEqual(requestView(stub.requests[0]).tools.filter((name) => name.startsWith('events_') || name.startsWith('schedule_')).sort(), ['events_list', 'events_off', 'events_on', 'events_sources', 'schedule_add', 'schedule_list', 'schedule_remove']);
  assert.match(JSON.stringify(stub.requests[0].body.messages), /# Event sources/);

  const timer = (await hub.bus.list()).find(({ id }) => id === 'short-timer');
  assert.equal(timer.id, 'short-timer');
  assert.equal(timer.session, agent.id);
  assert.equal(hub.sessionOpen(agent.id), true);

  const gm = await createGmSession({ host, settings: gmSettings({ apiKey: 'k', model: 'stub', baseUrl: stub.url }), hub, interactive: false });
  t.after(() => gm.close());
  const gmList = JSON.parse(JSON.stringify(await gm.tools().find((tool) => tool.name === 'events_list').execute({}, {})));
  assert.deepEqual(gmList.map(({ id, session }) => [id, session]), [['ended', null], ['short-timer', agent.id]]);

  assert.deepEqual(await hub.tick(Date.now() + 2000), ['short-timer']);
  await hub.idle();
  const woken = userMessages(agent).filter(({ data }) => data.source.kind === 'plugin');
  assert.equal(woken.length, 1);
  assert.deepEqual(woken[0].data.source, { kind: 'plugin', plugin: '@thebird/freddie-events' });
  const [, job, reason, prompt] = FOLLOW_UP.exec(woken[0].data.content.map((block) => block.text).join(''));
  assert.deepEqual([job, reason, prompt], ['short-timer', 'interval', 'check the tab again']);
  assert.match(requestView(stub.requests[2]).messages.filter((message) => message.role === 'user').at(-1).text, /check the tab again/);
  assert.equal(stub.requests.length, 4);

  assert.deepEqual(await hub.emit('birdman', { type: 'title', value: 'Marrow', targetId: 'T1', title: 'Marrow', url: 'https://example.test/' }), ['tab-watch']);
  await hub.idle();
  assert.equal(stub.requests.length, 5);
  assert.match(requestView(stub.requests[4]).messages.filter((message) => message.role === 'user').at(-1).text, /reason="event:birdman"/);
  assert.equal(userMessages(agent).filter(({ data }) => data.source.kind === 'plugin').length, 2);
  assert.deepEqual((await hub.bus.list()).map(({ id, fired }) => [id, fired]).sort(), [['ended', 3], ['short-timer', 1], ['tab-watch', 1]]);

  assert.deepEqual(notified, ['a turn finished', 'a turn finished', 'a turn finished']);
  const logged = await host.fsOp({ op: 'read', path: `${hub.path}.log` });
  assert.match(logged.text ?? logged.content ?? JSON.stringify(logged), /"sub":"short-timer"/);
});

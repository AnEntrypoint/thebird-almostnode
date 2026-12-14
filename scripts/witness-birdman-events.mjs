import { join, resolve } from 'node:path';
import { MODES, createScope, fsText, pageModule, redact, requireFiles, root, serveOn, setProvider, shellOf, sleep, startProvider, startSite, waitUntil } from './witness-kit.mjs';
import { createServer } from 'node:http';
import { requestView } from 'gm-lib/testing';
import { readFileSync } from 'node:fs';

const mode = process.argv[2] ?? 'chrome';
if (!MODES[mode]) {
  console.error(`mode is one of ${Object.keys(MODES).join(', ')}`);
  process.exit(2);
}
const site = resolve(process.env.SITE ?? join(root, '_site'));
const birdmanDir = resolve(process.env.BIRDMAN_DIR ?? join(root, '..', 'birdman'));
const desktopDir = resolve(process.env.WEB_XFCE_DIR ?? join(root, '..', 'web-xfce'));
const extension = join(birdmanDir, '.output', MODES[mode].extension);
requireFiles([
  ['the built site (node scripts/build-pages.mjs, or SITE)', join(site, 'index.html')],
  ['the Birdman extension (npm run build in the birdman repo)', join(extension, 'manifest.json')],
]);

const results = { mode };
const scope = createScope();

const FIXTURE_TITLES = { '/a': 'Fixture A', '/b': 'Fixture B', '/c': 'Fixture C', '/form': 'Fixture form' };
const FORM = '<input id="name"><button id="go" onclick="document.getElementById(\'out\').textContent = \'clicked\'">go</button><p id="out"></p><form action="/done" id="send"><input name="q" value="x"><button>send</button></form>';

const respond = (fixture) => (record) => {
  const lastUser = [...record.messages].reverse().find((message) => message.role === 'user')?.text ?? '';
  const afterTool = record.messages.at(-1).role === 'tool';
  if (lastUser.includes('reason="event:birdman"')) {
    if (afterTool) return { text: `tab event handled: ${record.messages.at(-1).text.match(/Fixture [A-Z]/)?.[0] ?? 'no title seen'}` };
    return { tools: [{ name: 'thebird_browser', args: { action: 'tabs' } }] };
  }
  if (afterTool) return { text: 'watching the fixture tab' };
  return {
    tools: [
      { name: 'thebird_browser', args: { action: 'attach', match: { url: `${fixture}/a` } } },
      { name: 'events_on', args: { source: 'birdman', filter: { type: 'title' }, action: { type: 'prompt', prompt: 'the watched tab changed title; list the tabs with thebird_browser and say what the title is now' } } },
    ],
  };
};

try {
  const thebirdUrl = await startSite(scope, site);
  const fixture = await serveOn(
    scope,
    createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(`<!doctype html><title>${FIXTURE_TITLES[request.url.split('?')[0]] ?? 'Fixture done'}</title><body>fixture ${request.url}${request.url === '/form' ? FORM : ''}</body>`);
    }),
  );
  const { stub, config } = await startProvider(scope, respond(fixture));

  const { info, watched, thebird, grant } = await MODES[mode].launch({ scope, extension, thebirdUrl, fixtureUrl: `${fixture}/a`, birdmanDir, desktopDir });
  Object.assign(results, { browser: info.browser, birdman: info.birdman });
  results.vendoredClient = JSON.parse(readFileSync(join(root, 'web', 'vendor', 'birdman', 'manifest.json'), 'utf8')).commit;
  results.thebirdIsEmbedded = mode === 'embedded';

  const { booted, typeAndWait } = shellOf(thebird);
  const hook = () => thebird.evaluate(`(() => {
    const hub = globalThis.THEBIRD_EVENT_HUB;
    const emit = hub.emit.bind(hub);
    globalThis.THEBIRD_SEEN = [];
    hub.emit = (source, event) => {
      if (source === 'birdman') globalThis.THEBIRD_SEEN.push(event);
      return emit(source, event);
    };
    return true;
  })()`);
  const views = () => stub.requests.map((request) => requestView(request));
  const followUps = () => views().filter((request) => request.messages.at(-1).role === 'user' && request.messages.at(-1).text.includes('reason="event:birdman"')).length;

  await booted();
  results.page = await thebird.evaluate(`({
    crossOriginIsolated: globalThis.crossOriginIsolated,
    sharedArrayBuffer: typeof SharedArrayBuffer,
    opfs: typeof navigator.storage?.getDirectory,
    webLocks: typeof navigator.locks,
    serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
    engine: document.body.dataset.engine,
    gmTools: document.body.dataset.gmTools,
  })`);

  await setProvider(thebird, config);
  await typeAndWait('echo shell-worker-ok > /workspace/witness.txt && cat /workspace/witness.txt', 'shell-worker-ok');
  results.shellWorkerRanACommand = true;

  await grant();
  await typeAndWait('gm -p "Watch the fixture tab and tell me when its title changes."', 'watching the fixture tab');
  results.subscription = (await thebird.evaluate('globalThis.THEBIRD_EVENT_HUB.bus.list()')).map(({ id, source, filter, action }) => ({ id, source, filter, action: action.type }));

  await hook();
  const before = views().length;
  await watched.goto(`${fixture}/b`);
  results.watchedTabNowTitled = await watched.title();
  await waitUntil('the woken turn', () => followUps() >= 1 && views().length >= before + 2);
  results.birdmanEventsTheHubReceived = await thebird.evaluate('globalThis.THEBIRD_SEEN');
  const final = views().filter((request) => request.messages.at(-1).role === 'tool').at(-1);
  results.followUpTheModelSaw = views().find((request) => request.messages.at(-1).text?.includes('reason="event:birdman"')).messages.at(-1).text;
  results.tabsToolResultInTheTurn = final.messages.at(-1).text.slice(0, 400);
  results.turnRanFromTheBirdmanEvent = /Fixture B/.test(final.messages.at(-1).text) && followUps() >= 1;
  await sleep(1000);
  results.log = (await fsText(thebird, '/workspace/.gm/sessions/events.json.log')).split('\n').slice(-3);

  const loadedAt = await thebird.evaluate('performance.timeOrigin');
  await thebird.evaluate('setTimeout(() => location.reload(), 0)');
  await booted(loadedAt);
  await sleep(6000);
  await hook();
  const reloaded = followUps();
  await watched.goto(`${fixture}/c`);
  await waitUntil('the turn after the reload', () => followUps() >= reloaded + 1 && views().at(-1).messages.at(-1).role === 'tool');
  results.afterReloadEventsTheHubReceived = await thebird.evaluate('globalThis.THEBIRD_SEEN');
  results.afterReloadTabsToolResult = views().at(-1).messages.at(-1).text.slice(0, 400);
  results.eventsAfterReloadFromRearming = /Fixture C/.test(results.afterReloadTabsToolResult) && results.afterReloadEventsTheHubReceived.some((event) => event.type === 'title' && event.value === 'Fixture C');
  await thebird.evaluate(`globalThis.THEBIRD_EVENT_HUB.bus.off(${JSON.stringify(results.subscription[0].id)})`);
  results.toolActions = await thebird.evaluate(`(async () => {
    const { createBirdmanTool } = ${await pageModule('web/birdman-browser.js')};
    const tool = createBirdmanTool({ fsOp: globalThis.THEBIRD_GM_HOST.fsOp });
    const run = async (input) => JSON.parse(await tool.execute(input));
    const opened = await run({ action: 'open', url: ${JSON.stringify(`${fixture}/form`)} });
    const target = opened.targetId;
    await new Promise((done) => setTimeout(done, 2000));
    const read = await run({ action: 'read', target, selector: 'body' });
    const typed = await run({ action: 'type', target, selector: '#name', text: 'typed by thebird' });
    const clicked = await run({ action: 'click', target, selector: '#go' });
    const evaluated = await run({ action: 'evaluate', target, expression: "document.getElementById('name').value + ' / ' + document.getElementById('out').textContent" });
    const shot = await run({ action: 'screenshot', target, path: '/workspace/birdman/form.png' });
    const submitted = await run({ action: 'submit', target, selector: '#send' });
    const after = await run({ action: 'read', target });
    const closed = await run({ action: 'close', target: 'owned' });
    return { opened, read: read.text ?? read, typed, clicked, evaluated: evaluated.value?.text ?? evaluated, screenshot: shot, submitted, after: after.title ?? after, closed };
  })()`);
  await watched.close();
  results.closedEvent = await waitUntil('the closed event', async () => (await thebird.evaluate('globalThis.THEBIRD_SEEN')).find((event) => event.type === 'closed' && event.url.endsWith('/c')));
  results.workspaceFileSurvivedReload = (await fsText(thebird, '/workspace/witness.txt')) === 'shell-worker-ok';
} catch (error) {
  results.error = String(error.stack ?? error).slice(0, 800);
} finally {
  await scope.close();
}

console.log(redact(JSON.stringify(results, null, 1), ['stub-key']));
process.exit(results.error || results.turnRanFromTheBirdmanEvent !== true || results.eventsAfterReloadFromRearming !== true || !results.closedEvent ? 1 : 0);

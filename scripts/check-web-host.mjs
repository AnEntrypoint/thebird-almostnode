import { join } from 'node:path';
import { runNode, sleep } from './witness-kit.mjs';

const root = process.cwd();
const chrome = process.env.CHROME_BIN ?? '/data/cache/bin/chromium';
const host = '127.0.0.1';
const port = Number(process.env.THEBIRD_HOST_CHECK_PORT ?? 4173);
const siteRoot = join(root, '_site');
const base = `http://${host}:${port}`;
let checks = 0;
let failures = 0;

const check = (name, ok, value) => {
  checks++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${value === undefined ? '' : `: ${value}`}`);
  if (!ok) failures++;
};

const command = (script, args) => runNode(script, args, { ...process.env, CHROME_BIN: chrome });

const cli = (args) => command('bin/thebird-web-host.js', args);

const untilServed = async (url, { deadlineMs = 120000, attemptMs = 10000, everyMs = 500 } = {}) => {
  const deadline = performance.now() + deadlineMs;
  let last = { status: 0, error: 'not requested' };
  while (performance.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(attemptMs) });
      last = { status: response.status, error: '' };
      await response.body?.cancel();
      if (response.status === 200) return last;
    } catch (error) {
      last = { status: 0, error: `${error.name}: ${error.message}` };
    }
    await sleep(everyMs);
  }
  return last;
};

const build = await command('scripts/build-pages.mjs', []);
check('site build exits 0', build.code === 0, build.code);
const chromium = async (url) => {
  const result = await command('scripts/dump-dom-ready.mjs', [url]);
  return { code: result.code, stdout: result.output, stderr: result.output, attempts: 1 };
};

const started = await cli(['start', '--host', host, '--port', String(port), '--root', siteRoot]);
check('canonical host start exits 0', started.code === 0, started.code);
check('canonical host prints URL', started.output.includes(`${base}/`), started.output.split('\n').find((line) => line.includes('http')) ?? '');
check('canonical host prints isolation mode', started.output.includes('isolation: coop-coep'), 'coop-coep');
try {
  const status = await cli(['status', '--host', host, '--port', String(port), '--root', siteRoot]);
  check('canonical host status reports running', status.code === 0 && /pid \d+/.test(status.output), status.output);

  const http = async (path) => {
    const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(5000) });
    return { status: response.status, type: response.headers.get('content-type') ?? '', coop: response.headers.get('cross-origin-opener-policy') ?? '', coep: response.headers.get('cross-origin-embedder-policy') ?? '', body: await response.text() };
  };
  const rootPage = await http('/');
  check('GET / returns HTTP 200', rootPage.status === 200, rootPage.status);
  check('GET / content type is text/html', rootPage.type.startsWith('text/html'), rootPage.type);
  check('GET / sends COOP same-origin', rootPage.coop === 'same-origin', rootPage.coop);
  check('GET / sends COEP require-corp', rootPage.coep === 'require-corp', rootPage.coep);
  const craftCli = (args) => command('bin/thebird-craft.js', args);
  const craftEnsure = await craftCli(['ensure']);
  check('craft CLI ensure exits 0', craftEnsure.code === 0, craftEnsure.code);
  const craftProcessesBoot = await http('/__thebird/craft/processes');
  check('lazy craft processes absent at boot', craftProcessesBoot.body.includes('"processes":[]') && craftProcessesBoot.body.includes('"lazy":true'), craftProcessesBoot.body.slice(0, 80));
  const craftRegistry = await http('/__thebird/craft');
  check('lazy craft registry is live', craftRegistry.status === 200 && ['gridcraft','wordcraft','pdfcraft'].every((id) => craftRegistry.body.includes(id)), 'gridcraft/wordcraft/pdfcraft');
  const samples = await (await fetch(base + '/__thebird/craft/samples', { method: 'POST' })).json();
  check('craft sample documents generated', samples.ok === true && Object.values(samples.samples).filter((value) => typeof value === 'string').length >= 3, 'sheet/doc/pdf samples');
  for (const [intent, app] of [['review sheet.xlsx','gridcraft'],['edit document.docx','wordcraft'],['render report.pdf','pdfcraft']]) {
    const routed = await (await fetch(base + '/__thebird/craft/intent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: intent }) })).json();
    check('MCP intent routes ' + intent, routed.app === app, routed.app ?? 'missing');
    const descriptor = await http('/__thebird/mcp/' + app);
    check(app + ' lazy MCP descriptor is live', descriptor.status === 200 && descriptor.body.includes('lazy') && descriptor.body.includes('tools'), descriptor.status);
    const call = await (await fetch(base + '/__thebird/mcp/' + app, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: app + '.info', params: {} }) })).json();
    check(app + ' MCP call activates native CLI lazily', call.ok === true && call.result?.pid > 0, 'pid ' + (call.result?.pid ?? 'missing'));
  }
  const craftAfter = await http('/__thebird/craft/processes');
  check('native craft processes exit after lazy calls', craftAfter.body.includes('"processes":[]'), craftAfter.body.slice(0, 80));
  const craftTask = await (await fetch(base + '/__thebird/craft/task', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'show sample.csv', file: 'sample.csv', method: 'gridcraft.cat' }) })).json();
  check('craft task returns document output', craftTask.ok === true && craftTask.result?.stdout?.includes('alpha'), (craftTask.result?.stdout ?? '').split('\n')[0] ?? 'missing');
  const craftSite = await http('/sites/gridcraft/documents/sample.csv');
  check('craft folder is served at /sites/gridcraft/', craftSite.status === 200 && craftSite.body.includes('alpha'), craftSite.status);
  const unknownSite = await http('/sites/not-a-craft-app/');
  check('an id that is no craft app is not served at /sites/', unknownSite.status === 404, unknownSite.status);

  const dom = await chromium(`${base}/?hostCheck=${Date.now()}`);
  check('Chromium headless exits 0', dom.code === 0, dom.code);
  check('browser title is thebird terminal', dom.stdout.includes('<title>thebird</title>'), dom.stdout.match(/<title>[^<]*<\/title>/)?.[0] ?? 'missing');
  check('terminal engine is ready', dom.stdout.includes('data-engine="ready"'), 'data-engine="ready"');
  check('gm host tools are wired in-session', dom.stdout.includes('data-gm-tools="wired"'), 'data-gm-tools="wired"');
  check('gm prompt has normal-computer semantics', dom.stdout.includes('data-gm-prompt="normal-computer"'), 'data-gm-prompt="normal-computer"');
  check('gm prompt has no host refusal markers', dom.stdout.includes('data-gm-refusals="none"'), 'data-gm-refusals="none"');
  const refusalDetector = await import('gm-lib');
  const commandQuestion = 'Create a normal Node server, inspect files, and run npm install and npm start.';
  check('gm command-oriented self-check has no refusal phrases', refusalDetector.assertNoHostRefusal(refusalDetector.gmPromptFor(commandQuestion)).length === 0, 'no refusal phrases');
  check('the page is a plain terminal: no features button, no sidebar', !/id="features|id="webserver-shell|features-toggle/.test(dom.stdout) && dom.stdout.includes('id="settings-toggle"'), 'settings only');
  if (dom.code !== 0) console.log(dom.stderr.slice(-1200));
} finally {
  const stopped = await cli(['stop', '--host', host, '--port', String(port), '--root', siteRoot]);
  check('canonical host stop exits 0', stopped.code === 0, stopped.code);
  check('canonical host stop reports managed PID', /stopped web host pid \d+|no managed web host is running/.test(stopped.output), stopped.output);
  const after = await cli(['status', '--host', host, '--port', String(port), '--root', siteRoot]);
  check('canonical host status reports stopped', after.code === 1 && after.output === 'stopped', after.output);
}

console.log(`RESULT PASS=${checks - failures} FAIL=${failures}`);
process.exitCode = failures ? 1 : 0;

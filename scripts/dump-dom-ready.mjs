import { startBrowser } from './browser-driver.mjs';
import { makeProfile, createScope, sleep } from './witness-kit.mjs';

const url = process.argv[2];
const scope = createScope();
const profile = makeProfile(scope, 'thebird-host-dom-');
try {
  const browser = await startBrowser({ chrome: process.env.CHROME_BIN ?? '/data/cache/bin/chromium', profile });
  scope.defer(() => browser.close());
  const { targetId } = await browser.send('Target.createTarget', { url });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  let dom = '';
  let ready = false;
  for (let i = 0; i < 240 && !ready; i++) {
    const { result } = await browser.send('Runtime.evaluate', { expression: 'document.documentElement.outerHTML', returnByValue: true }, sessionId);
    dom = result?.value ?? '';
    ready = dom.includes('data-boot="ready"') && dom.includes('data-engine="ready"') && dom.includes('data-feature-count="5"');
    if (!ready) await sleep(250);
  }
  process.stdout.write(dom);
  if (!ready) {
    process.stderr.write('DOM did not reach runtime readiness\n');
    process.exitCode = 1;
  }
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
} finally {
  await scope.close();
}

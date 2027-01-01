import assert from 'node:assert/strict';
import { startProviderServer } from 'gm-lib/testing';
import { BROWSER, siteTest } from './harness.mjs';

const REPLY = 'stand-in says hello 4711';

const standIn = async (use) => {
  const model = await startProviderServer(() => ({ text: REPLY }));
  try {
    await use({ apiKey: 'made-up-key', model: 'stand-in', provider: 'stand-in', baseUrl: model.url });
    assert.ok(model.requests.length, 'the stand-in model was not asked');
  } finally {
    await model.close();
  }
};

siteTest('the shell starts from a static host and runs commands', async ({ page, enter, see }) => {
  assert.equal(await page.evaluate(() => crossOriginIsolated), BROWSER !== 'webkit');
  await enter(`printf 'b\\na\\n' | sort | paste -sd, - && node -e "console.log('n=' + 6 * 7)"`);
  await see('a,b');
  await see('n=42');
});

siteTest('a file written in the shell is still there after a reload', async ({ page, enter, see, prompt, ready, focus }) => {
  await enter('echo persisted-$((1000+234)) > keep.txt && echo saved-$((1+1))');
  await see('saved-2');
  await prompt();
  await page.reload();
  await ready();
  await focus();
  await enter('cat keep.txt');
  await see('persisted-1234');
});

siteTest('a framed bare terminal does not ask for Freddie, which the page beside it holds', async ({ page }) => {
  const frame = async (name, search) => {
    await page.evaluate(([id, src]) => {
      const element = document.createElement('iframe');
      element.name = id;
      element.src = new URL(src, document.baseURI).href;
      element.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
      document.body.append(element);
    }, [name, search]);
    await page.frameLocator(`iframe[name="${name}"]`).locator('body[data-boot="ready"]').waitFor({ state: 'attached', timeout: 60000 });
    return page.frame(name);
  };
  await frame('holder', '?sandbox=default');
  await page.waitForFunction(() => navigator.locks.query().then(({ held }) => held.some((lock) => lock.name.includes('freddie'))), null, { timeout: 60000, polling: 200 });
  const bare = await frame('bare', '?embed=term&sandbox=default');
  await page.waitForTimeout(8000);
  assert.equal(await bare.locator('#freddie-owner').count(), 0);
});

siteTest('opencode opens its full-screen interface and leaves again', async ({ page, enter, see, prompt }) => {
  for (let round = 0; round < 8; round += 1) {
    await enter('clear; opencode');
    await see('Ask anything');
    await page.keyboard.press('Control+d');
    await prompt();
  }
  await enter('echo back-$((2+3))');
  await see('back-5');
});

if (BROWSER === 'chromium') {
  siteTest("opencode's web interface answers from the server the terminal uses", ({ page, enter, see }) => standIn(async (gm) => {
    await page.evaluate((settings) => localStorage.setItem('thebird.gm', JSON.stringify(settings)), gm);
    const web = await page.context().newPage();
    await web.goto(new URL('web/opencode/gui.html', page.url()).href);
    const shows = (wanted) => web.waitForFunction((text) => document.body.innerText.includes(text), wanted, { timeout: 90000, polling: 200 });
    await shows(gm.model);
    await web.keyboard.type('say hello from the web interface');
    await web.keyboard.press('Enter');
    await shows(REPLY);
    await page.bringToFront();
    await enter('clear; opencode session list');
    await see('ses_');
    await web.close();
  }));
}

siteTest('gm opens its terminal interface and answers', ({ page, enter, see, until, prompt }) => standIn(async (gm) => {
  await page.evaluate((settings) => {
    globalThis.THEBIRD_GM = settings;
  }, gm);
  await enter('gm');
  await until(() => document.body.dataset.tui === 'gm');
  await see('/help');
  await enter('say hello');
  await see(REPLY);
  await enter('/exit');
  await prompt();
}));

siteTest('Freddie starts in the page and answers', ({ page }) => standIn(async (gm) => {
  const answered = await page.evaluate(async (settings) => {
    globalThis.THEBIRD_GM = settings;
    const freddie = await globalThis.THEBIRD_FREDDIE.startUi();
    const described = await freddie.fetch(new Request('http://freddie.internal/api/host.describe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: 'smoke', method: 'host.describe', payload: {} }),
    }));
    const { result } = await described.json();
    const { answer } = await freddie.prompt('say hello');
    return { status: described.status, ok: result.ok, answer };
  }, gm);
  assert.deepEqual(answered, { status: 200, ok: true, answer: REPLY });
}));

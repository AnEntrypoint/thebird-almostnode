import { check, getRelay, group, runAt } from '../shared.mjs';

const SRCDOC = "(() => { const f = document.querySelector('[data-panel=\"progress\"] iframe'); return f ? (f.srcdoc || '') : null; })()";

group('panel-host', async () => {
  const relay = await getRelay();
  const url = relay.url;
  const seen = {};
  await runAt(url, {
    label: 'panel-host',
    timeoutMs: 600000,
    initScript: 'window.__errs = []; window.addEventListener("error", (e) => window.__errs.push(String(e.message))); window.addEventListener("unhandledrejection", (e) => window.__errs.push("rejection: " + String(e.reason)));',
    interact: async ({ type, press, evaluate, settle }) => {
      await settle("document.body.dataset.boot === 'ready'", 480000);
      await type('mkdir -p /workspace/panels/progress && echo "<h1 id=v>progress v1</h1>" > /workspace/panels/progress/index.html');
      await press('Enter');
      seen.first = await settle("(() => { const f = document.querySelector('[data-panel=\"progress\"] iframe'); return Boolean(f && f.srcdoc.includes('progress v1')); })()", 60000).then(() => true, () => false);
      seen.firstSrcdoc = await evaluate(SRCDOC);
      seen.mountedCount = await evaluate("document.getElementById('panels')?.dataset.count ?? null");
      await type('echo "<h1 id=v>progress v2</h1>" > /workspace/panels/progress/index.html');
      await press('Enter');
      seen.reloaded = await settle("(() => { const f = document.querySelector('[data-panel=\"progress\"] iframe'); return Boolean(f && f.srcdoc.includes('progress v2')); })()", 60000).then(() => true, () => false);
      seen.secondSrcdoc = await evaluate(SRCDOC);
      seen.sandbox = await evaluate("document.querySelector('[data-panel=\"progress\"] iframe')?.getAttribute('sandbox') ?? null");
      await type('rm -r /workspace/panels/progress');
      await press('Enter');
      seen.removed = await settle("document.querySelector('[data-panel=\"progress\"]') === null", 60000).then(() => true, () => false);
      seen.errs = await evaluate('JSON.stringify((window.__errs ?? []).slice(0, 6))');
    },
  });
  check('a folder written under /workspace/panels appears as a panel on the page', seen.first === true && seen.mountedCount === '1', JSON.stringify({ first: seen.first, mountedCount: seen.mountedCount, srcdoc: (seen.firstSrcdoc ?? '').slice(0, 120) }));
  check('editing the panel file reloads the panel on its own (hot reload)', seen.reloaded === true && (seen.secondSrcdoc ?? '').includes('progress v2'), JSON.stringify({ reloaded: seen.reloaded, srcdoc: (seen.secondSrcdoc ?? '').slice(0, 120) }));
  check('the panel frame is sandboxed to scripts only, with no same-origin access to the page', seen.sandbox === 'allow-scripts', JSON.stringify({ sandbox: seen.sandbox, errs: seen.errs }));
  check('removing the panel folder removes the panel from the page', seen.removed === true, JSON.stringify({ removed: seen.removed }));
});

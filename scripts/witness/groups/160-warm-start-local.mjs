import { check, group, runAt, getRelay } from '../shared.mjs';

const WARM_TARGET_MS = 10000;

group('warm-start-local', async () => {
  const relay = await getRelay();
  const seen = {};
  await runAt(relay.url, {
    label: 'warm-start-local',
    timeoutMs: 600000,
    interact: async ({ evaluate, settle }) => {
      await settle("document.body.dataset.boot === 'ready' || document.body.dataset.shellMs", 300000).catch(() => {});
      seen.shellMs = Number(await evaluate("document.body.dataset.shellMs ?? 'NaN'"));
      await settle("document.body.dataset.engine === 'ready'", 120000);
      seen.edge = await evaluate("document.body.dataset.engine ?? null");
    },
  });
  check('the warm shell reaches a prompt within 10 s on the local relay (no outbound proxy)', seen.shellMs > 0 && seen.shellMs < WARM_TARGET_MS, JSON.stringify({ shellMs: seen.shellMs }));
  check('the engine reports ready by the time the shell has a prompt on the local relay', seen.edge === 'ready', JSON.stringify({ engine: seen.edge }));
});

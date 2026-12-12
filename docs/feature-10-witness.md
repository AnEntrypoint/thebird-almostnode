# Feature 10: browser operations through birdman, witness

Run in the project's open-source Chromium with the Birdman extension (/data/workspace/birdman/.output/chrome-mv3, version 0.2.0) loaded, the thebird page served by the local relay, and the extension switched on for the thebird tab by dispatching its toolbar action (the same way the extension's own probe does).

## What was wrong

The `playwriter` command runs in the shell worker, and the vendored Birdman client there posted its messages to the worker itself, so the extension in the page never saw them: every command ended with "The Birdman extension did not answer". Two fixes:

- `web/shell-client.js` relays the worker's birdman messages to the page window, and the extension's replies back to the worker.
- `scripts/vendor-birdman.mjs` generates a worker client that accepts messages that carry no source (relayed by the page). `web/vendor/birdman/client.js` was regenerated; `test/birdman-vendor.test.mjs` checks it against its manifest.

## Witnessed

| Step | Result |
|---|---|
| Page connects to the extension directly | connected |
| Direct from the page: create a tab, attach, navigate, read | the new tab shows the content of the page it navigated to |
| `playwriter status` in the thebird terminal, after the fix | `{"ready":true,"targets":[],"contexts":0,"ownedPages":0}` (before: "did not answer") |
| `playwriter execute 'const p = await context.newPage(); ...'` | a new browser tab appears (about:blank) |

## Open

Reading and navigating that tab from `playwriter execute` does not complete: goto and evaluate end with "Cannot read properties of undefined (reading 'result')" or finish with no output. The path to birdman works (status, tab creation), so this is in the program runner or the page wrapper (`web/playwriter-in-page.js`, `web/program-runner.js`), not in birdman. Not fixed in this change.

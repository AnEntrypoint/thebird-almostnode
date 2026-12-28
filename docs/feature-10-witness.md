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

## Second fix, and the deployed-site witness

`playwriter execute` still could not use the tab it created. Three more defects in `web/playwriter-in-page.js`, found by reading the program runner:

- The program prelude read one level of the bridge reply, but the builtin returns an envelope (`{code, out, err}`) whose `out` holds the answer, so a created page had no handle and every page call failed.
- The final result line went to the shadowed console (the bridge's), while the caller searched the program's real output, so a successful execute looked like it printed nothing.
- The `page` property was not configurable, so a second execute in the same worker failed with "Cannot redefine property".

`test/playwriter-program.test.mjs` runs the real prelude against a builtin that returns the real envelope (4 cases).

Witnessed on the deployed Pages site (deploy of 2e66dc4), extension loaded and switched on for the thebird tab:

| Step | Result |
|---|---|
| `playwriter status` | `{"ready":true,"targets":[],"contexts":0,"ownedPages":0}` |
| `playwriter execute`: new page, goto `web/features.json`, evaluate, return | returned `<url> => { "version": 1, "api": "TH`; the tab list shows the new tab at that URL |

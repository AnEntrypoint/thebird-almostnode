# Craft loader: contract for the web-xfce craft windows

The page loads the 13 craft web builds lazily, from a copy this repo mirrors to its Pages site in CI. Nothing is fetched until a craft app is loaded or opened.

## Entry point (in the page)

`globalThis.THEBIRD_CRAFT_LOADER`, also the `thebird_craft` agent tool:

- `apps()` – every mirrored app with its latest version.
- `load(app)` – resolve the latest build, download and verify it when it is not cached, activate it when nothing runs yet, otherwise offer the switch. Resolves to the status.
- `open(app)` – load if needed, resolve to `{ app, url, version, latest, switchOffered }`. The `url` is the running build.
- `switch(app)` – move to the offered build (only when it is fully cached) and remove the old build from the cache.
- `status(app)` – `{ phase, active, pending, installed, latest, progress, error, steps }`.
- `subscribe(fn)` – called on every step.

## URL scheme

- Running build: `<site>/craft-live/<app>/<version>/index.html`. Every file of the build is at `<site>/craft-live/<app>/<version>/<path>` and is served by the service worker from Cache Storage (`thebird-craft-v1`). The page is same origin with the terminal, so a web-xfce window must be opened on that origin to use this route.
- Source on the site (written by `scripts/mirror-craft.mjs`): `<site>/craft/index.json`, `<site>/craft/<app>/manifest.json`, `<site>/craft/<app>/<version>/<storedPath>`. A file over 8 MiB is stored as brotli (`<path>.br`) and restored byte for byte, verified against its sha256 in the manifest. Each stored file is under 100 MB, the Pages file cap.

## Steps the loader reports

`resolve`, `latest`, `cache-hit` (no download) or `download i/n` then `verify` per file, `cached`, then `activate` (first build) or `switch-offered` (a newer build beside the running one), `switch`, `removed`, and `failed` with the reason. A failure leaves the running build unchanged.

## Native host (per-app MCP)

When a node host serves the origin, its tools come from the app's own server:

- `GET <origin>/__thebird/craft/native/<app>/tools` – runs `<app>-cli mcp` with the read and write roots set to a per-app folder, and returns the `tools/list` result.
- `POST <origin>/__thebird/craft/native/<app>/call` with `{ "name": "...", "arguments": {...} }` – `tools/call` on the same server.

The binary is `<APP>_CLI` from the environment, else `<app>-cli` on PATH. Without a native host the route answers 503 and the loader's `native-tools` action reports that.
## Downloads never hang, and the agent never waits on one (2026-12-13)

- Every file streams with byte progress (the panel row reads `loading 25/26 12.3/30.9 MB`). A file that sends no bytes for 30 s is aborted and resumed from the bytes already received with a `Range` request (`retry` step in the log). A retry that makes progress resets the count, so a slow link never fails; five retries in a row with no new bytes fail the load, and the running build stays unchanged. An HTTP 4xx fails at once.
- `thebird_craft open {app}` answers at once: the load phase, byte progress and the last steps. The download continues in the background. `wait {app, seconds}` (default 30) waits for the load and for the app's control API, then answers with the state. The agent can call it again or carry on.

## Driving an opened app (same surface as web-xfce)

Once cached, `open` runs the build in the craft panel as `craft-live/<app>/<version>/index.html?control`, which publishes `window.<app>` (`commands`, `execute`, `docInspect`, `uiInspect`, `screenshot`, or the `request` channel). The tool's actions on it:

| Action | Does |
|---|---|
| `commands {app, filter}` | ids without a filter; id, label, parameters and enabled state with one |
| `execute {app, id, params}` | runs one command |
| `inspect {app, ui}` | the document, or the UI tree with `ui: true` |
| `render {app, path}` | writes the window as a PNG to /workspace (default `/workspace/<app>-render.png`) |

Files: a save or export that the app hands to the browser as a download (`file.save`, `file.saveAs`, `file.exportPdf`, ...) is captured and written to `params.path` in /workspace instead. `file.open {path}` with a /workspace path sends that file's bytes to the app. For wordcraft: `file.new`, `text.insert {text, paragraphs: true}`, `file.saveAs {path: '/workspace/a.docx'}`, `file.open {path: '/workspace/a.docx'}`, `document.text`.

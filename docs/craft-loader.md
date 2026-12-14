# Craft loader: contract for the web-xfce craft windows

The page loads the 13 craft web builds lazily, from a copy this repo mirrors to its Pages site in CI. Nothing is fetched until a craft app is loaded or opened, and no craft panel is on the page until an app is opened or the user asks for it.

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

The binary is `<APP>_CLI` from the environment, else `<app>-cli` on PATH. Without a native host (a static site such as Pages answers 404, a node host without the CLI answers 503) the loader's `native-tools` action says plainly that it is not available at this origin and that this is expected; the app itself is still driven in the page with `commands`, `execute`, `inspect` and `render`.
## Downloads never hang, and the agent never waits on one (2026-12-13)

- Every file streams with byte progress (the panel row reads `loading 25/26 12.3/30.9 MB`). A file that sends no bytes for 30 s is aborted and resumed from the bytes already received with a `Range` request (`retry` step in the log). A retry that makes progress resets the count, so a slow link never fails; five retries in a row with no new bytes fail the load, and the running build stays unchanged. An HTTP 4xx fails at once.
- `thebird_craft open {app}` answers at once: the load phase, byte progress and the last steps. The download continues in the background. `wait {app, seconds}` (default 30) waits for the load and for the app's control API, then answers with the state. The agent can call it again or carry on.

## Driving an opened app (same surface as web-xfce)

Once cached, `open` runs the build in the craft panel as `craft-live/<app>/<version>/index.html?control`, which publishes `window.<app>` (`commands`, `execute`, `docInspect`, `uiInspect`, `screenshot`, or the `request` channel). The tool's actions on it:

| Action | Does |
|---|---|
| `commands {app, filter, offset, limit, brief}` | ids without a filter; id, label, parameters and enabled state with one, a page at a time: at most 20 matches with detail, 100 as ids or with `brief: true` (id and label only). The answer is `{ total, offset, count, next, ids \| commands }`; `next` is the offset of the following page, `null` on the last, and a page is cut short before it passes 24,000 characters, so it is never truncated mid-entry |
| `execute {app, id, params}` | runs one command |
| `inspect {app, ui}` | the document, or the UI tree with `ui: true` |
| `render {app, path}` | writes the window as a PNG to /workspace (default `/workspace/<app>-render.png`) |

A craft app paints only while its panel is on screen and focused. `render` shows the panel and focuses its frame before it asks for the screenshot; when the app still presents no frame, the error says to show or focus the craft panel (`thebird_layout show panel:craft`) and call `render` again.

Files: a save or export that the app hands to the browser as a download (`file.save`, `file.saveAs`, `file.exportCsv`, `file.exportPdf`, ...) is captured and written to `params.path` in /workspace instead. When the app answers a `file.save*` or `file.export*` command that has a `path` with `no file system in the browser`, the command runs once more without `path`, so the app takes its download or file-picker route, and the capture writes the result to `params.path`; a command of those names that answers with a `base64` string (`file.saveBytes`, and `file.exportPdf` without `path`) has its bytes written to `params.path` and the string replaced by its length. When that rerun yields no file either (the real gridcraft build answers `file.saveAs` without a path with `null` and no download, and `file.exportCsv` without a path with `missing path`), a `params.path` ending in `.xlsx`, `.csv`, `.tsv`, `.json` or `.html` (or the command `file.exportCsv` or `file.exportHtml`) runs `file.saveBytes {format}` and writes its bytes. Every write is read back with `stat`: the answer's `savedTo` lists each path with the size the sandbox file system reports (`via: file.saveBytes` when the bytes command produced it), and a size that differs, or a save with `params.path` that no route produced, is an error naming each command tried and what it answered, never `{result: null}`. A `file.save*` or `file.export*` without `path` that answers `null` and hands the page no file is an error as well. A download that arrives up to one second after the command answered is still captured. The file-picker capture is installed as soon as the app answers `ready`, before any command. An app that saves through the browser file picker (`showSaveFilePicker`, which the page does not otherwise provide) is served by the same capture: the handle is named after `params.path`, its bytes are written there through the page file system, and without `params.path` the app's suggested name lands in /workspace. `file.open {path}` with a /workspace path sends that file's bytes to the app. For wordcraft: `file.new`, `text.insert {text, paragraphs: true}`, `file.saveAs {path: '/workspace/a.docx'}`, `file.open {path: '/workspace/a.docx'}`, `document.text`.

## The craft panel is not on screen until it is needed (2026-12-13)

The page mounts the `observability` panel on load and leaves `craft` out. `panel:craft` is created, un-hidden and placed by the tile layout when:

- an app is opened: `thebird_craft` `open` or `wait` (the control mount asks for the tile before it looks for the app frame), or `THEBIRD_CRAFT_LOADER.open(app)`;
- the user asks for it: the `craft` button in the tab bar, or `thebird_layout` `show {id: 'panel:craft'}` (the tile layout runs the tile's provider before it shows a tile, `tileLayout.provide(id, ensure)`).

Loading a build (`load`, `status`, `list`, the background download that `open` starts) does not mount it. The panel's `×` hides it again until one of the above happens. The tools `thebird_craft` and `thebird_layout` are unchanged for the agent; `thebird_layout` `get` lists `panel:craft` only once it is mounted.

Witness (local web host serving the built site, headless Chromium, a one-file wordcraft stand-in mirrored under `craft/`): on load `.thebird-panel` was `["observability"]`, no `#craft-view`, `thebird_layout get` listed `term:primary` and `panel:observability`; `THEBIRD_CRAFT_LOADER.load('wordcraft')` left it that way; `thebird_craft open` mounted `craft` and `get` then listed `panel:craft`; `commands`, `execute text.insert` and `inspect` answered `{"text":"hello"}`; `×` hid the panel and the `craft` button brought it back; on a fresh page `thebird_layout show panel:craft` mounted it; `THEBIRD_CRAFT_LOADER.open('wordcraft')` mounted it. A real agent turn (`gm -p` on `meta/muse-ember-1.1:free` through OpenRouter) opened wordcraft, inserted text and answered `{"text":"agent wrote this"}`, with the panel absent before the turn and present after.

## One app at a time, and a command channel that must answer (2026-12-14)

The craft panel has one frame, so opening `wordcraft` replaces `gridcraft`: the browser unloads the old app, which is not kept addressable. `open` and `mount` answer `replaced: <app>`; a command for the closed app fails at once with `gridcraft is not running ... the craft panel now shows wordcraft, which replaced gridcraft: call thebird_craft open gridcraft to bring it back`, and opening it again closes the other one.

An app counts as ready only after it answered a no-op round trip (its `commands` listing, or the `ui.commands` request) on its own channel, not when `window.<app>` merely has callable methods: the control `ready` answer, and so `wait`, is `ready: true` only then, and otherwise carries an `error` when the API is present but silent. `commands`, `execute`, `inspect` and `render` run the same probe first (once per loaded document), show and focus the craft panel and probe again, and then fail within about two probe limits (default 2 s each) with `... its command channel does not answer ...`, where the app's own 30 s request timeout used to hang them. `open` on an app whose API is present but silent reloads the frame (`reloaded: true`), while an app still loading (no API yet) is left alone, so a second `open` never restarts a download-bound start.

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

## A fresh frame per swap, a laid-out frame per command, and a bounded paint (2026-12-15)

A live audit on a real desktop still reported that swapping gridcraft for wordcraft left the panel silent (`commands`, `execute`, `wait` and a reload all failed) and that `render` timed out at 30 s while `execute` was healthy. The mechanisms below are what the control now does about the causes a real browser has and a headless one hides; the swap wedge itself did not reproduce (see Witness), so these are hardening, each with a test against the fake-app harness (`test/craft-control.test.mjs`).

- **A fresh browsing context on every swap.** `mount` of a different build (another app, or another version) removes the `#craft-view` iframe and puts a clone of it (same id, style, place in the panel) in its position before it sets `src`, instead of navigating the element in place. The old document, its wasm instance and its GPU surface are torn down before the new app starts, nothing of the old app can answer for the new one, and an unload that is slow in the old document cannot delay the new one. The first mount into an empty frame stays in place. `open` and `mount` answer `recreated: true` when they did this. The wasm and its fetches stay in the service worker's Cache Storage and the HTTP cache, so a swap costs a start, not a download. The craft panel's `open` button and its paint routine look the frame up by id, so they follow the replacement.
- **Reload means a fresh frame.** `open` on an app whose API is present but silent, or whose frame has shown no API for more than `startupMs` (default 30 s) since it was navigated, recreates the frame. An app that is still inside `startupMs` is left alone, so a second `open` never restarts a start that is merely slow.
- **A started app gets a moment to answer.** `commands`, `execute`, `inspect` and `render` probe the channel; when the first probe is silent they show and focus the panel, wait until the frame has a real size, dispatch a `resize` to the frame window and nudge its width by one pixel for a moment (the canvas resize observer repaints without a reload), and keep probing until `settleMs` (default 6 s) after the API first appeared, at least one more probe limit. A long-silent app still fails within about two probe limits. The error names the seconds since the API appeared and the frame's size.
- **`ready` needs a painted frame.** After the channel answers, `ready` (and so `wait`) waits for one `requestAnimationFrame` tick inside the frame, repainting with the same nudge once when none comes. `ready: true` means answered and painted; an app that answers but does not paint answers `ready: false, answered: true, painted: false` with the frame's size, saying that `commands` and `execute` may still work and `render` needs a painted frame.
- **`render` is bounded and repaints once.** It shows and focuses the panel, waits up to `layoutMs` (default 2 s) for the frame to be laid out with a nonzero size and not `display: none`, `visibility: hidden` or detached (otherwise it fails at once with `no layout after show and focus (0×0 px, not rendered ...)`), then asks for the screenshot with a limit of `renderMs` (default 8 s) in place of the app's own 15 to 30 s. When that fails or times out it repaints (show, focus, layout wait, resize, one-pixel nudge, one frame tick) and asks once more, without reloading. The final error says what the frame was and that the panel must be on screen.

The timeouts are options of `createCraftControl`: `probeMs`, `startupMs`, `settleMs`, `layoutMs`, `paintMs`, `renderMs`.

### Witness (2026-12-15)

Headed Chromium 158 under `xvfb-run` (WebGPU on the software Vulkan adapter), the real thebird page built by `scripts/build-pages.mjs` and served by `src/web-host.js` with the real gridcraft 0.20.0 and wordcraft 0.21.0 builds mirrored under `craft/`, driven only through the page's `thebird_craft` and `thebird_layout` tools, sequence gridcraft, wordcraft, gridcraft. The panel was left visible (`visible`), hidden by `thebird_layout hide panel:craft` (`tilehide`; the tools' `show` brings it back), made `display: none` by an ancestor the layout cannot undo (`cssnone`) and left behind a second foreground tab (`bgtab`, timers and frames throttled).

| Step | before (HEAD) | after |
|---|---|---|
| swap, `wait` until ready (`visible`) | grid 0.7 s, word 1.6 s, grid 1.0 s | grid 0.9 s, word 1.7 s, grid 0.8 s |
| `commands`, `execute` after a swap (`visible`) | 0.1 to 0.3 s | 0.1 to 0.3 s |
| `render` (`visible`, `tilehide`) | 0.7 to 1.2 s | 0.7 to 1.1 s |
| `render` (`cssnone`, panel cannot be shown) | grid 16.1 s timeout, word 0.05 s `viewport is not capturable` | 2.0 s, `no layout after show and focus (0×0 px, not rendered ...)` |
| `render` (`bgtab`) | 5.1 s | 5.1 s |
| `wait` (`bgtab`) | 1.6 to 2.2 s | 2.1 to 3.1 s (adds the frame tick the throttled tab delivers once a second) |
| wordcraft `text.insert`, `file.saveAs /workspace/a.docx`, `document.text` | 6.9 kB docx, text read back | the same |

Neither the old nor the new code showed the swap wedge, in the real page or in a bare iframe harness, with the iframe visible, `display: none`, zero size, off screen, `visibility: hidden` or behind another tab, with the CPU throttled four and eight times, with swaps made before the previous app started, or with WebGPU on or off. What reproduced was the render failure shape of the audit (a frame that cannot be laid out gives the app's `never reported a capturable size` after 15 s), which is now an immediate named error, and the dependence of everything on a throttled frame (`bgtab`). The real desktop's GPU and window manager were not available here, so the swap wedge itself is unverified against them.

To run the witness: unpack the two builds (`gridcraft-web-*.zip`, `wordcraft-web-*.zip` of the craft releases) into folders and run

    CRAFT_GRID_DIR=/path/to/gridcraft CRAFT_WORD_DIR=/path/to/wordcraft PLAYWRIGHT_FROM=/path/with/node_modules/ xvfb-run -a node scripts/witness-craft-headed.mjs

Options: `CRAFT_ROUNDS` (swaps, default 3, gridcraft and wordcraft alternating), `CRAFT_VIEWPORT` (for example `700x800`), `CRAFT_MODES` (comma list of `visible,tilehide,cssnone,bgtab`), `CHROME_BIN` (default `/usr/bin/chromium`), `CHROME_ARGS`, `CRAFT_GRID_VERSION`, `CRAFT_WORD_VERSION`. It needs a display, Playwright and a Chromium, runs outside CI, prints one line per step and exits 1 when a step other than the `cssnone` renders fails.

## A swap that never paints: teardown, escalation and the frame's own console (2026-12-15)

A live audit on the real desktop (panel frame 313×520) passed gridcraft completely (wait, commands, `cell.set`, inspect, render), then `open wordcraft` answered `replaced`, `recreated: true`, and the new frame's API object appeared but never painted and never answered, for 293 s and across reloads; swapping back to gridcraft failed the same way. So the failure is not a render that kills the instance: it is a start after a first app lived and was torn down. The same sequence (and 8 to 20 swaps, 313×520, 300×400, 800×600, software GL and software Vulkan WebGPU, the real page and a bare host, renders and commands between swaps) passed every time in headed Chromium 158 under `xvfb-run`, so the mechanism on the real desktop's GPU and window manager is not established. What the control now does about each cause a real browser can have, each with a test in `test/craft-control.test.mjs`:

- **Explicit teardown before the replacement starts.** Every recreation first releases the old frame: the WebGL contexts it created are lost (`WEBGL_lose_context`), WebGPU canvas contexts are unconfigured, GPU devices are destroyed, canvases are sized to 0 and the window navigates to `about:blank`; then the control waits a teardown tick (`teardownMs`, default 150 ms) so the GPU process can free the surface before the new app asks for one. The contexts and devices are recorded by hooks installed in the new document as soon as it commits (`HTMLCanvasElement.getContext`, `GPUAdapter.requestDevice`), not by guessing which canvases exist.
- **Recovery gets heavier each time it fails.** A counter of recreations since any app last answered picks the step: 0 a clone of the frame, 1 a new `iframe` element with the document URL `?control&retry=1` (the service worker ignores the query, so it is the same build, a new document request) and a 3× longer teardown wait, 2 and later a new element inside a new `display: contents` slot (`data-thebird-craft-slot`) with `retry=2` and a 10× wait. The counter resets when an app answers. `open` on a silent or crashed app, a swap, and `wait` all use it.
- **`wait` recovers by itself.** When the API appeared more than `stallMs` (default 15 s) ago and nothing answers, or the frame never showed an API for `startupMs`, or the frame crashed, `wait` recreates the frame (up to three times in one call) and keeps waiting; the answer carries `recreated: <n>`.
- **A new frame is shown and focused at once.** After a recreation `mount` asks for the panel again and focuses the new frame, because `show` before the swap acted on the old element.
- **The frame's console travels with the error.** Hooks keep the last 60 lines of `console.error` and `console.warn`, uncaught errors, unhandled rejections, `webglcontextlost`, context-creation failures, `getContext` returning null, `requestAdapter` returning null and `GPUDevice.lost` across every frame, tagged by frame number and app. A failure about a silent or unstarted app ends with `Frame console: ...` (the last five errors, else the last five lines); `wait` answers `frameConsole` while not ready. A line that looks like a wasm trap or panic (`RuntimeError`, `unreachable`, `panicked`, `already borrowed`, out of memory, device lost) marks the frame crashed: commands fail at once with `the app crashed: <line>` instead of waiting out `settleMs`, and `open` recreates it.
- **One operation at a time.** `commands`, `execute`, `inspect` and `render` are queued, so a render (the app's own `ui.screenshot` readback, which fails with `geometry changed while it was captured` if a resize arrives mid-capture) never overlaps a command or another render. The queue is per frame, so a command stuck on a dead frame does not hold up its replacement. A recreated frame also stops the old frame's wake-up timer.

Faults injected into the real apps in headed Chromium (a first document load whose script removes `navigator.gpu` and every WebGL context, or makes `requestAdapter` return null, or rejects `WebAssembly.instantiate` with an out-of-memory error): the app never published an API or never started; with only the first document load poisoned `wait` recreated the frame once (the clone), the second load was clean, and the app answered and rendered; with every load poisoned the frames went clone, `retry=1`, `retry=2`, and `wait` ended after about 25 s with `recreated: 3` and `frameConsole: ["#1 gridcraft warn: getContext(webgl2) returned null", ...]`. These show the recovery path and diagnostics work against a start that fails for a reason independent of the old instance; they do not show that the real desktop's failure is one of these. The first audit after this change should read `frameConsole` and the `Frame console:` lines to name the real cause.

Options added to `createCraftControl`: `stallMs`, `teardownMs`.

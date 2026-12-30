# The agent's browser operations through Birdman

Birdman is the browser tooling, and `thebird_browser` is the agent tool for it: its description and the capability shapes in the system prompt say so, so a request to use Birdman reaches this tool. The agent drives the other tabs with `thebird_browser` (web/birdman-browser.js). The page talks to Birdman with the vendored client (web/vendor/birdman/client.js, its manifest names the birdman commit). Each action addresses a tab by target (a targetId from tabs or open) or by match ({ title } or { url }, a substring).

## Actions

| Action | Birdman calls | Notes |
|---|---|---|
| status | Browser.getVersion | connected, product, backend and the owned tabs |
| tabs {probe?} | Target.getTargets | each tab with owned: true when this agent opened it; probe attaches every tab and adds `actionable` (false with the error for a tab that cannot be driven, such as one whose session the browser no longer knows) |
| find {match} | Target.getTargets, filtered | the tabs a match selects |
| attach {match or target} | resolves a tab, returns its targetId and attaches it (Target.attachToTarget, Page.enable) | an attached tab's title, address, load and close events reach the `birdman` event source |
| open {url, reuse?} | Target.createTarget (background), then waits for the new tab to leave about:blank and complete | reuses an owned tab at the same url unless reuse is false; answers the final url and title |
| navigate | Page.navigate, then waits for the location to change and the document to complete | |
| read / evaluate | Runtime.evaluate | read returns title, url, readyState and visible text, capped at 16 KiB |
| click | the client's click: trusted Input events; on Firefox a page script. A hidden (background) tab is brought to the front first (`Page.bringToFront`), because a headed browser drops mouse input aimed at a hidden tab; the result carries `activated: true` when it did, and the click fails when the tab cannot be shown | confirms the element exists |
| type {selector, text} | the client's type: trusted insertText, falling back to the page; replaces the field text | the tool then waits 150 ms and reads the field again, because the client reads back at once and a field that appends after the insertion (an autocomplete, a rich editor) passes that read. A field that differs is replaced once through the page (select, set, input and change events) and read again after another settle: the result is then `{method: "script", repaired: true, drift, value}` where drift is the text first read back, and the re-read waits 400 ms. Every successful type answers `value`, the field text as the last read returned it, so a caller sees what the field held rather than what was asked. Text a page appends later than the 150 ms read (a 300 or 500 ms ghost completion) is not seen on success: the tool adds no second read to every type, so read the field when that matters. A field that still differs fails with an error naming the typed text and the text the field holds. A rich (contenteditable) field is compared with whitespace flattened, a plain field exactly |
| submit {selector, confirm?} | the client's submit: confirms by navigation, or by the confirm expression becoming true | without confirm, a submit that stays on the page waits until the run is interrupted (no default time limit) |
| screenshot {path?, format?, quality?} | Page.captureScreenshot (viewport only, `captureBeyondViewport: false`) | written to /workspace/birdman/ (`.png`, or `.jpg` for jpeg; a relative `path` is taken inside it, an absolute one is used as given, `..` is refused) and answers `{path, bytes, width, height, format}`, `bytes` being exactly the decoded length of what was written (base64 padding excluded) and the size read from the image header. `format` is `png` (default) or `jpeg`; `quality` is an integer 0-100 and applies to jpeg only (anything else is refused). A capture whose longest edge exceeds 1600 px (a high-DPI display captures at device pixels) is taken again with a clip over the viewport and a scale that brings the longest edge to 1600, up to three captures in all; a backend that ignores the clip (Firefox) keeps its own size, which the result reports |
| switch | Target.activateTarget | |
| close {target} or close {target: "owned"} | Target.closeTarget | close owned closes exactly the tabs the agent opened |

The `birdman` shell command makes the same calls for opencode and for a person in the Terminal: `birdman status`, `birdman open <url>`, `birdman read <target>` and the others it lists when run alone.

## Owned tabs

The agent's opened tabs are one registry per storage (localStorage key thebird.birdman.owned), shared by every tool instance. Tabs that the agent opened are closed by close owned, and by Birdman itself when the grant is released; a released grant empties the registry. Tabs the agent only attached to are never closed by it.

## Detection and fallback

- A presence probe posts hello and waits up to 3 s. `ready` means granted; `released` means the grant was dropped on this tab; no answer means `unreachable`.
- Unreachable and released tabs answer every action except open with `{error: 'birdman-unreachable', state, next, install}`, where install names the release zips and the steps. Without a grant, open falls back to a plain window the agent cannot drive.
- The 3 s bound is for detection only; no action has a time limit.
- Birdman installed but not active on the tab (it answers `idle`): every action answers `{error: 'birdman-inactive', state: 'inactive', next, install}`, where `next` is Birdman's own activation message (click its toolbar button on this tab, or list the site under its options).

## Events

An attached tab (the attach action, or any action that reads or drives it) reports to the page's event hub through the `birdman` source: `title`, `url`, `load` and `closed`, each with the tab's `targetId`, `title` and `url`. The source, its filters and the witnesses are in [agent-events.md](agent-events.md#birdman-tab-events). The listener is installed by web/birdman-events.js when a Birdman link becomes ready on a page that has a hub, and when the page boots with a saved `birdman` subscription (`rearmBirdmanEvents`); without Birdman, with Birdman inactive on the tab, or released, nothing listens and nothing fires.

## Embedded in a desktop

When thebird is an iframe (web-xfce's Thebird window), the extension answers only the top window of the tab, so web/birdman-frame.js carries the page's Birdman messages up to the parent and re-dispatches the parent's replies with this window as the source; the parent must relay them (web-xfce does, web/js/birdman-relay.mjs) and announces itself with `{channel: 'birdman-relay', kind: 'ready'}`. The parent origin is `location.ancestorOrigins[0]`, else the referrer's origin; with neither, nothing is carried.

| Embedded, and | Answer |
|---|---|
| the desktop tab is granted | the action runs through the desktop |
| Birdman answers `idle` on the desktop tab | `birdman-inactive`; `next` says to click the toolbar button on the desktop tab, not inside this window |
| the parent does not relay | `birdman-embedded`; `next` says to open thebird in its own tab, or embed it in a desktop that relays Birdman |
| the parent relays and nothing answers | `birdman-embedded`; `next` says to install or enable Birdman, activate it on the desktop tab and reload the desktop page |

The playwriter builtin runs in the shell worker, which cannot see whether the page is embedded, so it still reports Birdman's own message there.

Witness (2026-12-13, Chrome 158, Birdman 0.3.2, desktop from web-xfce): web-xfce `npm run test:birdman-embedded`, see its docs/birdman-embedded.md. A `gm -p` turn in the embedded window read the `#secret` of another tab through the desktop on a scripted provider and on `meta/muse-ember-1.1:free` through OpenRouter.

## Witnesses

- Birdman 0.2.1 (2026-12-13): grant, status, open, read, evaluate, click, navigate, type, screenshot, switch, close, release and re-grant on the deployed site, extension loaded in /data/cache/bin/chromium.
- Birdman 0.3.0 (2026-12-13): attach by url and by title, reuse of an opened tab, close owned with no tab left behind, a form typed and submitted with confirmation by navigation, and release leaving no tab. See docs/agent-events.md.

## Firefox

Birdman's Firefox backend has no trusted input, so click and type fall back to the page (method script).

Witness (2026-12-13, Firefox 162.0 headless from ~/.cache/birdman-firefox, Birdman 0.3.2 built from the birdman repo's firefox-mv2, vendored client v0.3.1, the built site served by `src/web-host.js`; `npm run witness:birdman-events -- firefox`): thebird loads and boots (`crossOriginIsolated` true, `SharedArrayBuffer`, OPFS, Web Locks, service worker control, engine ready); the shell worker runs `echo shell-worker-ok > /workspace/witness.txt && cat /workspace/witness.txt` and the file is still there after a reload; the stub provider drives a `gm -p` turn; Birdman is granted with its toolbar button, and the tool's actions run against a fixture on another origin: open, read, type (`method: "script"`), click (`method: "script"`), evaluate (`typed by thebird / clicked`), screenshot (13152 bytes), submit (`navigated: true, confirmed: true`), close owned (the one tab). The tab events and the wake after a reload are in [agent-events.md](agent-events.md#birdman-tab-events-live-witnesses-2026-12-13). Nothing failed in thebird on Firefox. What is Firefox's: a navigation reports the address as the tab's title before the real title (the event hub gets two `title` events).

Not run on Firefox: a real model turn, and the released v0.3.1 extension.

## Chrome

The same run on Chrome 158.0.8127.88 (`npm run witness:birdman-events -- chrome`, and `embedded` for the web-xfce desktop): click and type run with `method: "input"`; every other result matches Firefox.

A tab is attached once and its session kept. When an action on it fails with `Session with given id not found` (the browser dropped the session, as it does for a tab that navigated to another process or was detached by another debugger), the action attaches the tab again and runs once more; `attach` always replaces the kept session with a new one. A tab that cannot be attached fails with `tab <id> is listed but cannot be attached: <reason>`; `tabs {probe: true}` shows which listed tabs are like that before an action is tried.

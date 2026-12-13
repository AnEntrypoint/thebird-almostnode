# The agent's browser operations through Birdman

The agent drives the other tabs with `thebird_browser` (web/birdman-browser.js). The page talks to Birdman with the vendored client (web/vendor/birdman/client.js, see its manifest for the release). Each action addresses a tab by target (a targetId from tabs or open) or by match ({ title } or { url }, a substring).

## Actions

| Action | Birdman calls | Notes |
|---|---|---|
| status | Browser.getVersion | connected, product, backend and the owned tabs |
| tabs | Target.getTargets | each tab with owned: true when this agent opened it |
| find {match} | Target.getTargets, filtered | the tabs a match selects |
| attach {match or target} | resolves a tab and returns its targetId | |
| open {url, reuse?} | Target.createTarget (background) | reuses an owned tab at the same url unless reuse is false |
| navigate | Page.navigate, then waits for the location to change and the document to complete | |
| read / evaluate | Runtime.evaluate | read returns title, url, readyState and visible text, capped at 16 KiB |
| click | the client's click: trusted Input events; on Firefox a page script | confirms the element exists |
| type | the client's type: trusted insertText, falling back to the page; replaces the field text and checks it reads back | |
| submit {selector, confirm?} | the client's submit: confirms by navigation, or by the confirm expression becoming true | without confirm, a submit that stays on the page waits until the run is interrupted (no default time limit) |
| screenshot | Page.captureScreenshot | PNG written to /workspace/birdman/ |
| switch | Target.activateTarget | |
| close {target} or close {target: "owned"} | Target.closeTarget | close owned closes exactly the tabs the agent opened |

## Owned tabs

The agent's opened tabs are one registry per storage (localStorage key thebird.birdman.owned), shared by every tool instance. Tabs that the agent opened are closed by close owned, and by Birdman itself when the grant is released; a released grant empties the registry. Tabs the agent only attached to are never closed by it.

## Detection and fallback

- A presence probe posts hello and waits up to 3 s. `ready` means granted; `released` means the grant was dropped on this tab; no answer means `unreachable`.
- Unreachable and released tabs answer every action except open with `{error: 'birdman-unreachable', state, next, install}`, where install names the release zips and the steps. Without a grant, open falls back to a plain window the agent cannot drive.
- The 3 s bound is for detection only; no action has a time limit.
- Birdman installed but not active on the tab (it answers `idle`): every action answers `{error: 'birdman-inactive', state: 'inactive', next, install}`, where `next` is Birdman's own activation message (click its toolbar button on this tab, or list the site under its options).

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

Birdman's Firefox backend has no trusted input, so click and type fall back to the page (method script). Firefox is not witnessed on this host: /usr/bin/firefox is a snap that refuses to start here. The Firefox branch is covered by the unit tests only.

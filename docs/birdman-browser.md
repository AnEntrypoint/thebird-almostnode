# The agent's browser operations through Birdman

The agent drives the other tabs with `thebird_browser` (web/birdman-browser.js). The page talks to Birdman with the vendored client (web/vendor/birdman/client.js, Birdman 0.3.0 from its release, see its manifest). Each action addresses a tab by target (a targetId from tabs or open) or by match ({ title } or { url }, a substring).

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

## Witnesses

- Birdman 0.2.1 (2026-12-13): grant, status, open, read, evaluate, click, navigate, type, screenshot, switch, close, release and re-grant on the deployed site, extension loaded in /data/cache/bin/chromium.
- Birdman 0.3.0 (2026-12-13): attach by url and by title, reuse of an opened tab, close owned with no tab left behind, a form typed and submitted with confirmation by navigation, and release leaving no tab. See docs/agent-events.md.

## Firefox

Birdman's Firefox backend has no trusted input, so click and type fall back to the page (method script). Firefox is not witnessed on this host: /usr/bin/firefox is a snap that refuses to start here. The Firefox branch is covered by the unit tests only.

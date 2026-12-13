# The agent's browser operations through Birdman

The agent drives the browser with `thebird_browser` (web/birdman-browser.js, registered in web/gm-host-tools.js). The page talks to the Birdman extension with the vendored client (web/vendor/birdman/client.js) over window messages; the shell worker's playwriter shim is unchanged.

## Contract

| Action | Birdman calls (Chrome) | Notes |
|---|---|---|
| status | Browser.getVersion | connected, product, backend |
| tabs | Target.getTargets | page targets, minus the orchestrator tab |
| open {url} | Target.createTarget (background) | returns the targetId; the URL may not have committed yet |
| navigate {target, url} | Page.navigate, then polls until the location changes and the document is complete | |
| read {target, selector?} | Runtime.evaluate | title, url, readyState and visible text, capped at 16 KiB |
| evaluate {target, expression} | Runtime.evaluate (returnByValue, awaitPromise) | value capped at 16 KiB |
| click {target, selector} | Input.dispatchMouseEvent (move, press, release) at the element's centre | Firefox: element.click() |
| type {target, selector, text, clear?} | focus, Input.insertText | Firefox: value set and input and change events |
| screenshot {target, path?} | Page.captureScreenshot | PNG written to /workspace/birdman/<target>-<n>.png |
| switch {target} | Target.activateTarget | |
| close {target} | Target.closeTarget | |

## Detection and fallback

- A presence probe posts `hello` and waits up to 3 s. `ready` means the tab is granted; `closed` means the grant was released on this tab (state `released`); no answer means `unreachable`.
- An unreachable or released tab answers every action except `open` with `{error: 'birdman-unreachable', state, next, install}`. `install` names the release zips (birdman-chrome.zip, birdman-firefox.zip) and the steps: unzip, load the extension, then click its toolbar button on this tab.
- Without a grant, `open` opens a plain window with `window.open`; the agent cannot drive that window (`controllable: false`).
- The 3 s presence bound is a detection bound: no operation has a time limit.

## Firefox

Birdman's Firefox backend emulates a fixed set of methods and has no trusted input, so click and type use DOM events there (method `dom`). Firefox was not available to witness on this host: /usr/bin/firefox is a snap that refuses to start here. The Firefox branch is covered by unit tests only.

## Witness (2026-12-13, deployed site, /data/cache/bin/chromium, Birdman 0.2.1 chrome zip from the latest release)

Fresh profile. The extension worker was found, the thebird page was loaded, and the grant was given by dispatching the toolbar action on the thebird tab, as Birdman's own probe does.

| Step | Result |
|---|---|
| status before grant | birdman-unreachable, state unreachable, install steps |
| grant | orchestrator origin https://anentrypoint.github.io recorded |
| status | connected, Chrome/156.0.0.0, chrome-debugger |
| open https://example.com/ | a targetId; tabs listed it |
| read | title Example Domain, its text |
| evaluate | document.title and 2 * 21 = 42 |
| click a | method input; the page navigated to iana.org |
| navigate https://httpbin.org/forms/post | url reached |
| type into input[name=custname] | method input; the value read back as hello birdman |
| screenshot | /workspace/birdman/<target>-1.png, 17,421 bytes, PNG signature read back from the workspace |
| switch | Target.activateTarget ok |
| close | tab closed; tabs no longer lists it |
| release (toolbar button again) | state released; read answers birdman-unreachable with state released and the zip URL; open falls back to a plain window |
| re-grant | status connected again |

Found on the way:
- A wait for `document.readyState === 'complete'` passes on about:blank, so a freshly opened tab must be waited on by URL. navigate now waits for the location to change (636b19b).
- A navigation to a data: URL never committed in Chrome: the navigate call waited forever. The tool has no way to cancel a wait yet; a navigation that does not start should fail. See specs/queue/birdman.md.

# Feature 11: web-xfce backend hooks, witness

Run on the local relay with the page embedded in a separate-origin harness page that stands in for the desktop (it records every message and sends commands). Real clicks and keys in the terminal. Contract: docs/web-xfce-hooks.md.

| Step | Result |
|---|---|
| Page loads inside the harness | `interface.registered` for term:primary, and for each registered site |
| `gm panel new demo` in the terminal | `interface.registered` panel:demo with its html |
| harness sends list | the 6 interfaces |
| harness sends close panel:demo | reply ok; the tile is hidden (style visibility hidden in the page); `window.closed` |
| harness sends open panel:demo | reply ok; the tile is visible again |
| harness sends focus panel:demo | reply ok |
| harness sends close term:primary | error reply "the last terminal stays open" |
| `node -e ...listen(3100)` in the terminal | `interface.registered` port:3100 and a `notify` "server listening" |
| harness sends notify | echoed as a second `notify` event |
| `gm panel rm demo` | `interface.removed` panel:demo |

## Agent tool and craft, on the deployed site (deploy of 2e66dc4)

A scripted provider (local) turns `call <tool> <json>` into a tool call, so the agent tools run through the real gm session. A second listener on the same-origin broadcast channel `thebird-desktop` records the events.

| Step | Result |
|---|---|
| `thebird_desktop list` | the interfaces, including term:primary and panel:demo |
| `thebird_desktop close panel:demo` | `window.closed` event |
| `thebird_desktop open panel:demo` | `window.opened` event; the tile is visible again |
| `thebird_desktop close term:primary` | `{"error":"the last terminal stays open"}` |
| `thebird_desktop notify` | `notify` event with the title |
| `thebird_craft open gridcraft` | `interface.registered` craft:gridcraft with url `<site>/craft-live/gridcraft/0.20.0/index.html` |

## web-xfce

The web-xfce repo already reads this protocol (web/js/backend-bridge.mjs: `thebirdDesktop: 1`, `notify`, `interface.registered`, `interface.updated`, `interface.removed`) and has its own hosted craft-live witness (test/craft-live-hosted.test.mjs). The message shapes match; I did not run web-xfce against this build.
## Windows (local relay)

`/?embed=panel:demo` showed only the panel (774x431 at 4,4) with the tab bar, side panel and settings hidden, and its srcdoc held the edited content; `/?embed=term` showed only the terminal, hid the same chrome and ran `echo embed-ok`. Contract: docs/desktop-windows.md.

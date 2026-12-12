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

Not witnessed: a real web-xfce window (this repo has no desktop), the agent tool through a model (unit-tested: test/desktop-bridge.test.mjs), and `craft:` registration in this run (the craft loader code path is the same register call).

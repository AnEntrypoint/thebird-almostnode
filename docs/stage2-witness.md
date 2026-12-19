# Stage 2 witness: features 1 to 3 and 6 to 7

Run on the final tree of the stage 2 commit, on a local relay (`node scripts/start-thebird.mjs --port 8790`), in the project browser (open-source Chromium at /usr/lib/chromium/chromium, driven by playwriter). Every step is a click or a key press on the page; no state was written from outside. The agent used a scripted OpenAI-compatible stub (`gm-lib/testing`, one run on 2026-12-12), not a real gateway.

| Feature | Step on the live page | Result |
|---|---|---|
| 1 terminal renders | type `echo stage2-alpha` and Enter in terminal 1 | line shows `stage2-alpha` |
| 1 agent tool output | type `gm`, then a prompt, then `run tool` | the stub reply comes back; the Bash tool result `stage2-tool-ok` is returned to the model and printed as `TOOL-OUT[...]` |
| 2 tabs | click `+`, echo in tab 2, click tab 1, click the close mark on tab 2 | tab 2 shows its own output only; count goes 2, then 1 |
| 3 settings close | open with the Settings button, then Escape; Close button; click outside | each closes the panel |
| 3 settings save | open, click Save | panel stays closed after 1 s; the model value reads back |
| 6 refresh speed | warm echo; reload; first echo after reload | warm 89 ms; first after reload 80 ms; shell ready 1007 ms on first load, 662 ms after reload |
| 7 resume per tab | after a reload, the tab resumes its gm session | `gm --resume <same id>`, notice shows `(resumed)` |
| 7 New session | click `New session` while gm is open, then type a prompt without clicking the terminal | session id changes; the prompt reaches the model |
| 7 exit | `/exit` in gm | the stored id clears; the next refresh does not resume |
| 2 tab restore | open tab 2, reload | both tabs come back, tab 2 active |

Changes that made 7 pass (see the commit):
- `web/terminal.js`: tab list kept in sessionStorage (`thebird.tabs`); each tab keeps its gm session id (`thebird.tab.<key>`); a restored tab runs `gm --resume <id>`; a visible `New session` control in the tab bar.
- `web/gm-tui.js` (now gm-lib `src/tui/tui.js`): `runGmTui` reports the session id on start, on reset and on exit.
- `web/gm-session.js` (now gm-lib `src/core/session.js`): `load` returns null for a session that was never saved, so resuming it starts fresh instead of failing with ENOENT.
- `web/shell-worker.js`: `fsOp` now flushes to OPFS after each call. Before, a gm session file written through `fsOp` stayed in memory and was lost on refresh.
- `test/gm-session-resume.test.mjs`: the store returns null for an unsaved session and round-trips a saved one.

Not covered: shell state (working directory, environment) is not restored on refresh, only the gm session. The timing rows are one sample each.

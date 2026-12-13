# Agent events: scheduling, browser attach and the live-run frictions (2026-12-13)

Witnesses on the deployed site, one browser each, each run split to stay well under the gate's timeout (the longest was about seven minutes).

## The frictions from the live run

| Item | Result | Witness |
|---|---|---|
| a. scheduling | The agent wires its own timer with events_on({ source: "timer", every, action: { type: "prompt" } }) from gm-lib's bus. The subscription persists in /workspace/.gm/sessions/events.json, each firing is logged in events.json.log, and each follow-up runs as a new turn. | scheduling A and B below |
| b. browser attach, no leaks | thebird_browser attaches by title or url (a match), reuses a tab the agent already opened at the same url, tracks the tabs it opened (owned), closes them with close target "owned", and submits forms with confirmation. Release leaves no tab behind. | Birdman 0.3.0 attach run |
| c. discoverability | The page prompt lists every capability with a call in the shape that works (web/capability-shapes.js). Each example is validated against its tool's schema in the test suite. | test/capability-shapes.test.mjs |
| d. backoff | gm-lib retries transient failures five times with exponential backoff (0.5 s to 16 s), then says network or provider outage. | backoff run below |
| e. /tmp | /tmp exists in the page filesystem from boot and persists with /workspace. | /tmp run below |

## Runs

**Birdman 0.3.0 attach run** (Chrome, extension v0.3.0 from its release zip, fresh profile): baseline 3 tabs; open example.com returned a targetId; a second open of the same url reused it; attach by url matched a tab; read by title worked; tabs marked the opened tab owned; close owned closed it and left the baseline; typing into the httpbin form read back; submit confirmed by navigation; close owned closed the form tab; release left the baseline (0 tabs left over).

**/tmp and backoff run** (page): echo into /tmp/witness.txt and cat it worked, and after a full reload the file was still there. A session pointed at an unreachable provider answered "network or provider outage: custom at nonexistent.invalid did not answer after 5 attempts (Failed to fetch)" after 9 seconds.

**Scheduling A** (fresh profile): the agent, asked in the gm TUI, opened https://example.com/ with thebird_browser, read its title, and wired events_on timer every 30000 ms. The subscription ev-mxm85rty-1 was saved; two fires were logged; each follow-up re-read the tab with thebird_browser and said whether the title changed ("unchanged: still Example Domain"). The opened tab is owned.

Found by this run and fixed (6a2ab0b): each tool instance kept its own owned set, so the opened tab was not owned by the tool instance that closes tabs. The owned set is now shared per storage, with a test.

**Scheduling B** (same profile, same tab, reloaded): gm -c continued the session in the tab; the page reloaded; the terminal resumed the same session from sessionStorage ("gm TUI back in the same tab"); the subscription was still there; fires went from 10 to 11 after the reload.

Found by these runs (not product bugs, but what a reload needs): the provider key lives in Settings (localStorage key thebird.gm) and is restored on boot; a key set only as a page global is lost on reload, so the resumed session cannot start. The page's done flag waits for an idle shell, which a resumed TUI keeps busy; the readiness check uses the tools global instead.

## Limits, stated plainly

- The scheduled interval in the first witness was 30 seconds rather than the ten minutes of the live request. The timer source takes any duration (30s, 10m, 2h, or daily HH:MM); the code path is the same. The ten minute runs are below.
- An unconfirmed submit (no navigation and no confirm expression) waits until the run is interrupted. There is no default time limit, as specified; the tool description tells the agent to pass confirm for in-page forms.
- Birdman tab events are not a source yet (see Hooking Birdman in).
- Embedded windows (`?embed=term` and the like) have no hub: they are windows of the desktop page, whose own page already runs one, and a second hub on the same folder would write events.json twice.
- Each terminal tab has its own shell worker with its own in-memory copy of /workspace (hydrated from OPFS at tab start), so a file written in one tab's worker is announced by that tab, and a second tab sees the file only after its worker loads it.

## Host event sources (stage 2, 2026-12-13)

gm-lib e4b1e98 adds the event hub (`createEventHub`): the host registers its own sources and fires them with no session open, and a subscription wakes the agent. thebird runs one hub per session folder: `/workspace/.gm/sessions/events.json` in the page (`attachEventHub` in web/gm-host.js, called once by the primary terminal, shared by every tab's host as `host.eventHub`) and `<root>/.gm/sessions/events.json` on the Node host (`createNodeHost` in sdk/gm/node-host.js). The sources are one table, `SOURCE_TABLE` in web/agent-events.js; the registry definitions, the examples the model sees and the type checks on every fire are generated from it, so the agent's instructions list exactly the sources that can fire.

An event is `{ type, value, ...extra }`: `type` says which kind of event of the source it is, `value` is its main payload. A filter matches those fields (a string is a substring, anything else must be equal): `events_on({ source: "files", filter: { type: "write", value: "/workspace/notes/" }, action: { type: "prompt", prompt: "read the note that changed" } })`.

| Source | type: value | Extra fields | Fired from |
|---|---|---|---|
| terminal | exit: the exit code; output: the last 2000 characters it printed (not fired when empty) | command, tab | a command typed in a terminal tab finishes (`observeRuns` in web/thebird-state.js, reported by web/terminal.js). `gm` commands and the agent's own Bash calls are not reported |
| files | write, remove: the absolute path | none | the shell worker's flush (`onFlush` in web/shims/fs.js, `changesOf` in web/agent-events.js), so a command's redirect, the agent's `write_file`, a panel or the desktop each announce once persisted. Folders, and `.gm`, `.git`, `.thebird*` and `node_modules` paths, are not announced. At most 50 paths per flush |
| servers | listen, close: the port | tab | the tab's list of listening ports changes (`setSessionServers` in web/local-servers.js) |
| features | register, update, remove, clear: the feature id (empty for clear) | none | a feature request is applied (`applyFeatureRequest` in web/features-bridge.js); a request that throws fires nothing |
| craft | loaded, newer-build, failed: the app name | version, detail | web/craft-loader.js: a load finished with the running build ready (also when the build was already cached); a newer build is cached and waiting for a switch; a load failed, with the reason in detail |

The Node host registers `files` only (its `fsOp` writes, removes, renames and copies); it has no terminal tab, server list, feature cards or craft apps, so it offers no source that cannot fire. It builds the hub with `createNodeHost({ root, provider })`: the `provider` is what the hub uses to open a saved session when an event wakes it, and the host starts the hub's clock only when the program calls `host.eventHub.start()`.

Events fired before the hub exists (craft loads and feature requests during boot) wait in order, up to 200, and are delivered when the hub is bound.

### Wake behaviour

- A subscription remembers the session that made it. If that session is open (the gm TUI in a tab), the open session takes the prompt: a running turn is steered with it, otherwise it starts a turn. Witnessed: the second event arrived with the TUI open, one provider request, no second resume.
- If the session is closed, the page's `wake` (web/gm-host.js) hands the prompt to a terminal tab: the tab that last held that session, else a queued one, else the active tab, else any tab not in gm (`gmTerminals.resume` in web/terminal.js). The tab runs `gm --resume <id>` (`gm -c` for a subscription with no owner) and the follow-up text is submitted as the TUI's first message, so the turn shows in the terminal like a typed prompt. Several events for one closed session while its TUI is starting join into one start (`createWakeQueue`). The wake fails loud, as a `wake-failed` line in events.json.log (and a desktop notification when a desktop page listens), if the TUI never opens the session (a missing key, or an id that no longer exists; the terminal shows why). Witnessed with the provider settings emptied: the terminal printed `gm: gm is not configured` and the log got `wake-failed … the gm session did not open in terminal tab primary`.
- When every terminal is busy in another gm session, or the action is `run_code`, the prompt or body runs headless: the hub opens the saved session, runs it, closes it, one at a time.
- The hub ticks every second once the primary terminal's engine is ready, so a timer subscription fires with no session open, and one that came due while the browser was closed fires once at the next start (not once per missed interval). The clock holds a Web Lock (`thebird-event-hub`) for the life of the page; a second window queues behind it, so the same subscriptions are not ticked twice, and takes over when the first window closes.
- Rate limits are gm-lib's: 10 firings a minute per subscription, 60 in all, and an identical event in the same second fires once.

### Hooking Birdman in (not done here)

Birdman tab events are out of scope for this change; they wait on the Birdman work. The registration point is `agentEvents.define(name, spec)` in web/agent-events.js, with the same `{ about, extra, types, example }` shape as a row of `SOURCE_TABLE`, called at import time from web/birdman-browser.js (the page hub then offers it) and `agentEvents.emit('birdman', type, value, extra)` from the places a tab opens, navigates, changes title or closes. A fire of an undefined source or type throws, so a typo fails at the call.

## Witnesses on a local host (2026-12-13)

Built with `node scripts/build-pages.mjs`, served with `node scripts/serve-web-host.mjs --port 4199`, headless Chromium driven by Playwright, the stub provider `test/support/stub-openai.mjs` for the deterministic runs.

- A subscription on files (type write, value under /workspace/notes/) made by a `gm -p` turn, then no session open. `mkdir -p /workspace/notes && echo hello > /workspace/notes/a.txt` in the terminal: the terminal ran `gm --resume session_…`, the TUI showed `(resumed)` and the follow-up `<scheduled-follow-up job="ev-…" reason="event:files">`, the provider saw it as the last user message and answered. A second write with the TUI open produced one provider request and no second resume.
- A subscription on servers (type listen) with the session closed; `node -e "require('http').createServer(…).listen(3100)" &` in the terminal woke the session the same way. Stopping the server from its card fired `close=3100`.
- Terminal events for `ls /nope` (exit 2, output `ls: /nope: No such file or directory`) and `echo visible-output` (exit 0, output). `gm` commands were not reported.
- Feature events for register, update and remove of one card; craft events for a mirrored app (loaded 1.0.0; 1.1.0 published then loaded again: newer-build 1.1.0; a missing app: failed with the HTTP 404).
- The ten minute schedule, real clock, one browser kept open for 20 minutes: a `gm -p` turn made `events_on({ source: "timer", every: "10m", … })` at 21:05:57 and its session was closed. The log shows `fired` at 21:15:58 and 21:25:58, one each. The first firing found no open session, so the terminal resumed it (`(resumed)` once on screen) and the second went to the then-open session: the provider saw exactly two `reason="interval"` follow-ups.
- Firing after a browser restart, same subscription, another profile: the browser was closed at 21:07 with the timer due at 21:15:57, and relaunched at 21:17:27 with a new session store (no tab state). The hub fired once at start (the missed interval did not repeat), the terminal resumed `session_8f93…` and the turn ran (`fired` at 21:17:27, one follow-up seen by the provider).
- Two windows of the site in one profile hold one `thebird-event-hub` lock between them; when the first closes the second takes it over (`navigator.locks.query()`).
- One real turn through the page with the user's key set only as `window.THEBIRD_GM` at run time (model meta/muse-ember-1.1:free on OpenRouter): the stub made the subscription, the provider was switched to the real one in the page, a file write woke the closed session in the terminal, and the model called read_file on the file and replied with exactly its contents. The key was never written to a file, and the profile was discarded.

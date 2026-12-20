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
- Embedded windows (`?embed=term` and the like) have no hub: they are windows of the desktop page, whose own page already runs one, and a second hub on the same folder would write events.json twice.
- Each terminal tab has its own shell worker with its own in-memory copy of /workspace (hydrated from OPFS at tab start), so a file written in one tab's worker is announced (as a `files` event) by that tab only. The copies stay in step: after a worker writes its changes to OPFS it posts the changed paths on the BroadcastChannel `thebird-fs:<mount>`, and every other worker on the same sandbox re-reads those files from OPFS, drops removed ones, adds new directories and takes the directory times the writer posted (`applyPeerChanges` in `web/shims/fs.js`; a path the receiving worker has changed and not yet written is left alone, so the later write wins). Before, a second tab saw another tab's file only after a reload, and an edit made there to a stale copy wrote the old content back over the first tab's change. Witness: `test/event-store-windows.test.mjs`.

## Host event sources (stage 2, 2026-12-13)

gm-lib e4b1e98 adds the event hub (`createEventHub`): the host registers its own sources and fires them with no session open, and a subscription wakes the agent. thebird runs one hub per session folder: `/workspace/.gm/sessions/events.json` in the page (`attachEventHub` in web/gm-host.js, called once by the primary terminal, shared by every tab's host as `host.eventHub`) and `<root>/.gm/sessions/events.json` on the Node host (`createNodeHost` in sdk/gm/node-host.js). The sources are one table, `SOURCE_TABLE` in web/agent-events.js, walked by gm-lib's `defineSources` (the same walker the desktop's own sources use); the registry definitions, the examples the model sees and the type checks on every fire are generated from it, so the agent's instructions list exactly the sources that can fire.

An event is `{ type, value, ...extra }`: `type` says which kind of event of the source it is, `value` is its main payload. A filter matches those fields (a string is a substring, anything else must be equal): `events_on({ source: "files", filter: { type: "write", value: "/workspace/notes/" }, action: { type: "prompt", prompt: "read the note that changed" } })`.

| Source | type: value | Extra fields | Fired from |
|---|---|---|---|
| terminal | exit: the exit code; output: the last 2000 characters it printed (not fired when empty) | command, tab | a command typed in a terminal tab finishes (`observeRuns` in web/thebird-state.js, reported by web/terminal.js). `gm` commands and the agent's own Bash calls are not reported |
| files | write, remove: the absolute path | none | the shell worker's flush (`onFlush` in web/shims/fs.js, `changesOf` in web/agent-events.js), so a command's redirect, the agent's `write_file`, a panel or the desktop each announce once persisted. Folders, and `.gm`, `.git`, `.thebird*` and `node_modules` paths, are not announced. At most 50 paths per flush |
| servers | listen, close: the port | tab | the tab's list of listening ports changes (`setSessionServers` in web/local-servers.js) |
| craft | loaded, newer-build, failed: the app name | version, detail | web/craft-loader.js: a load finished with the running build ready (also when the build was already cached); a newer build is cached and waiting for a switch; a load failed, with the reason in detail |
| birdman | title: the new title; url: the new address; load: the address that finished loading; closed: the targetId | targetId, title, url | web/birdman-events.js, from the events Birdman sends for a tab the agent attached (see Birdman tab events) |

The Node host registers `files` only (its `fsOp` writes, removes, renames and copies); it has no terminal tab, server list or craft apps, so it offers no source that cannot fire. It builds the hub with `createNodeHost({ root, provider })`: the `provider` is what the hub uses to open a saved session when an event wakes it, and the host starts the hub's clock only when the program calls `host.eventHub.start()`.

Events fired before the hub exists (craft loads during boot) wait in order, up to 200, and are delivered when the hub is bound.

### Wake behaviour

- A subscription remembers the session that made it. If that session is open (the gm TUI in a tab), the open session takes the prompt: a running turn is steered with it, otherwise it starts a turn. Witnessed: the second event arrived with the TUI open, one provider request, no second resume.
- A Freddie session of the in-page host is attached to the same hub (`web/freddie/plugins-events.js`), so its subscriptions are owned by its session id and an open one takes the prompt as a followup user message; see freddie-page-host.md.
- If the session is closed, the page's `wake` (web/gm-host.js) hands the prompt to a terminal tab: the tab that last held that session, else a queued one, else the active tab, else any tab not in gm (`gmTerminals.resume` in web/terminal.js). The tab runs `gm --resume <id>` (`gm -c` for a subscription with no owner) and the follow-up text is submitted as the TUI's first message, so the turn shows in the terminal like a typed prompt. Several events for one closed session while its TUI is starting join into one start (`createWakeQueue`). The wake fails loud, as a `wake-failed` line in events.json.log (and a desktop notification when a desktop page listens), if the TUI never opens the session (a missing key, or an id that no longer exists; the terminal shows why). Witnessed with the provider settings emptied: the terminal printed `gm: gm is not configured` and the log got `wake-failed … the gm session did not open in terminal tab primary`.
- When every terminal is busy in another gm session, or the action is `run_code`, the prompt or body runs headless: the hub opens the saved session, runs it, closes it, one at a time.
- The hub ticks every second once the primary terminal's engine is ready, so a timer subscription fires with no session open, and one that came due while the browser was closed fires once at the next start (not once per missed interval). The clock holds a Web Lock (`thebird-event-hub`) for the life of the page; a second window queues behind it, so the same subscriptions are not ticked twice, and takes over when the first window closes. A window that is queued does not tick; when it takes over, gm-lib's `hub.start()` re-reads `events.json` first, fires what came due once and continues from now. With the store below its `events_list` is read from the file too, and each row carries `armed` (the timer has a next time) and `ticker` (`this-window`, `another-window` while it is queued behind the Web Lock, `stopped`): an armed row whose ticker is `stopped` is not firing, and one whose `nextAt` is in the past with ticker `another-window` is waiting on that window, not lost. A tick whose action throws saves the advanced `nextAt` and count and logs `action-failed` instead of leaving the file behind (gm-lib; thebird picks it up when its gm-lib pin moves past the event-bus fix).
- Rate limits are gm-lib's: 10 firings a minute per subscription, 60 in all, and an identical event in the same second fires once.

### Birdman tab events

The `birdman` source is registered at import time of web/birdman-browser.js (`agentEvents.define('birdman', …)` in web/birdman-events.js), so the page hub offers it and the model's instructions list it. It fires from the events Birdman's extension sends to the page's client (see the Events section of its README), for tabs the agent attached with `thebird_browser` (`attach`, or any action that reads or drives the tab):

| Birdman event | thebird event | Notes |
|---|---|---|
| `Target.targetInfoChanged`, address changed | `url`, value the new address | compared with the last address seen for the tab |
| `Target.targetInfoChanged`, title changed | `title`, value the new title | a browser may first report the address as a placeholder title while the page loads (Firefox always did in the witness, Chrome sometimes); filter on `value` to wait for the real one |
| `Page.loadEventFired` | `load`, value the address that finished loading | main frame only (a frame navigation with a `parentId` is ignored); title is left out when the tab info has not caught up with the navigation |
| `Target.targetDestroyed` | `closed`, value the targetId | last known title and url in the extras |

Every event carries `targetId`, and `title` and `url` when known, so a filter such as `{ type: "title", url: "example.com" }` works for any type. A tab's session is learnt from `Target.attachedToTarget`, from the agent's own attach, and, for tabs Birdman already held attached when the page loaded, from attaching again to each tab Birdman lists as attached (Birdman answers with the same session and sends no new event).

- One watcher listens per page and per hub: the first Birdman client of the page that is ready (every `thebird_browser` instance on the page shares the same events, because Birdman delivers each event to every client of the page). A client that loses its grant is replaced by the next one that connects.
- Nothing is listened to unless the page has a hub (an `?embed=` window has none), and nothing at all happens when Birdman is absent, inactive on the tab, or released: the client never becomes ready, so no listener is installed and no event is queued.
- The listener exists only after a Birdman link exists. A link is made by the first `thebird_browser` action, and again when the page boots with a `birdman` subscription saved (`rearmBirdmanEvents` in web/birdman-browser.js, called by the primary terminal once the hub starts): after a reload the page connects again and the saved subscription keeps firing, with no tool call in between. A page that boots with no `birdman` subscription does not probe Birdman.
- Embedded in a desktop (web-xfce), the desktop relays Birdman's events to each frame that has spoken, and the frame re-dispatches them to its client, so the same listener fires on the frame's hub. The relay delivers each event to every frame, so two Thebird windows in one desktop would each fire it on their own hub.

## Witnesses on a local host (2026-12-13)

Built with `node scripts/build-pages.mjs`, served with `node scripts/serve-web-host.mjs --port 4199`, headless Chromium driven by Playwright, the stub provider `gm-lib/testing` for the deterministic runs.

- A subscription on files (type write, value under /workspace/notes/) made by a `gm -p` turn, then no session open. `mkdir -p /workspace/notes && echo hello > /workspace/notes/a.txt` in the terminal: the terminal ran `gm --resume session_…`, the TUI showed `(resumed)` and the follow-up `<scheduled-follow-up job="ev-…" reason="event:files">`, the provider saw it as the last user message and answered. A second write with the TUI open produced one provider request and no second resume.
- A subscription on servers (type listen) with the session closed; `node -e "require('http').createServer(…).listen(3100)" &` in the terminal woke the session the same way. Stopping the server fired `close=3100`.
- Terminal events for `ls /nope` (exit 2, output `ls: /nope: No such file or directory`) and `echo visible-output` (exit 0, output). `gm` commands were not reported.
- A timer that disappeared from `events.json` with no `events_off` (audit 10, `ev-mxnibdqv-2`, fired 272 to 275, gone at a page reload) was a lost update. Every window has its own in-memory copy of the sandbox filesystem (`web/shims/fs.js`, hydrated once from OPFS and written back after each operation), and gm-lib's bus saved its whole list from one window's copy: a window that loaded before another created or advanced a timer wrote its older list over the file at its next save, and a second window's `events_on` was never seen by the window that ticks. gm-lib 5d24aa5 makes every save a transaction over the current file (Web Lock `gm-store:<path>` on the page host, re-read, merge per entry by `rev` with `fired` and `nextAt` taking the larger value, temp file renamed over the file, previous version in `events.json.bak`, removals as tombstones plus `removed` lines in `events.json.log`, `lost-entry` restored from the backup, an unreadable file kept as `events.json.corrupt-<ms>` and never saved over). thebird's part: the shell worker serves `fresh: true` reads from OPFS instead of the window's copy (`refreshFromDisk` in `web/shims/fs.js`, `web/fresh-fs-op.js`), and `startEventHub` marks the hub queued before it waits for the clock lock. Witness: `test/event-store-windows.test.mjs` (two windows with separate memory over one OPFS; its two bus tests run whenever the gm-lib pin has the store, as 4b53249 does). Not witnessed: the deployed reload boundary. The pins in `package.json`, `package-lock.json` and web-xfce's `web/vendor/gm-events/manifest.json` (`scripts/pin-gm-lib.mjs`) all name 4b53249.
- Craft events for a mirrored app (loaded 1.0.0; 1.1.0 published then loaded again: newer-build 1.1.0; a missing app: failed with the HTTP 404).
- The ten minute schedule, real clock, one browser kept open for 20 minutes: a `gm -p` turn made `events_on({ source: "timer", every: "10m", … })` at 21:05:57 and its session was closed. The log shows `fired` at 21:15:58 and 21:25:58, one each. The first firing found no open session, so the terminal resumed it (`(resumed)` once on screen) and the second went to the then-open session: the provider saw exactly two `reason="interval"` follow-ups.
- Firing after a browser restart, same subscription, another profile: the browser was closed at 21:07 with the timer due at 21:15:57, and relaunched at 21:17:27 with a new session store (no tab state). The hub fired once at start (the missed interval did not repeat), the terminal resumed `session_8f93…` and the turn ran (`fired` at 21:17:27, one follow-up seen by the provider).
- Two windows of the site in one profile hold one `thebird-event-hub` lock between them; when the first closes the second takes it over (`navigator.locks.query()`).
- One real turn through the page with the user's key set only as `window.THEBIRD_GM` at run time (model meta/muse-ember-1.1:free on OpenRouter): the stub made the subscription, the provider was switched to the real one in the page, a file write woke the closed session in the terminal, and the model called read_file on the file and replied with exactly its contents. The key was never written to a file, and the profile was discarded.

## Birdman tab events: live witnesses (2026-12-13)

`npm run witness:birdman-events -- <chrome|embedded|firefox>` (scripts/witness-birdman-events.mjs) loads the Birdman extension built in the birdman repo (`npm run build`, commit a5d81a1, package.json version 0.3.2, unreleased) into a real browser, serves the built site (`node scripts/build-pages.mjs`, `SITE` overrides the folder) and a fixture on another origin, and drives the page's terminal. Chrome and the desktop run through Playwright (`NODE_PATH=/opt/node-tools/node_modules`), Firefox through WebDriver BiDi with the Birdman repo's probe/remote.mjs. The provider is the stub (gm-lib/testing); no key is involved. The client the page used is the vendored one, web/vendor/birdman/client.js, the birdman checkout's own client/birdman.js at the commit its manifest records (the extension on the other end is the build of the same checkout).

Each run: boot the page; check the page facts (below); run a command in the terminal; grant Birdman (Chrome: the page's origin listed in Birdman's options; Firefox: the toolbar button); `gm -p "Watch the fixture tab and tell me when its title changes."` makes the stub call `thebird_browser attach` on the fixture tab and `events_on({ source: "birdman", filter: { type: "title" }, action: { type: "prompt", … } })`; the harness then navigates the fixture tab in the browser, and the session, closed after the `gm -p` turn, is woken. The follow-up turn lists the tabs with `thebird_browser` and the stub answers with the title it read. Then the page is reloaded with nothing but the saved subscription (no tool call), the fixture tab is navigated again and must wake the agent again; the fixture tab is closed; and the tool's actions run once (open, read, type, click, evaluate, screenshot, submit, close owned). Exit code 0 only if the turn ran, the post-reload turn ran and the close was heard.

Chrome 158.0.8127.88, page at its own origin:

```json
{
 "browser": "Chrome 158.0.8127.88", "birdman": "0.3.2", "vendoredClient": "v0.3.1",
 "page": { "crossOriginIsolated": true, "sharedArrayBuffer": "function", "opfs": "function", "webLocks": "object", "serviceWorkerControlled": true, "engine": "ready", "gmTools": "wired" },
 "subscription": [ { "source": "birdman", "filter": { "type": "title" }, "action": "prompt" } ],
 "birdmanEventsTheHubReceived (navigating the tab to /b)": [
  { "type": "load", "value": "http://127.0.0.1:35497/b", "url": "http://127.0.0.1:35497/b" },
  { "type": "url", "value": "http://127.0.0.1:35497/b", "title": "Fixture B", "url": "http://127.0.0.1:35497/b" },
  { "type": "title", "value": "Fixture B", "title": "Fixture B", "url": "http://127.0.0.1:35497/b" } ],
 "followUpTheModelSaw": "<scheduled-follow-up job=\"ev-…\" reason=\"event:birdman\">\nthe watched tab changed title; list the tabs with thebird_browser and say what the title is now\n</scheduled-follow-up>",
 "tabsToolResultInTheTurn": "{\"tabs\":[{…\"title\":\"about:blank\"…},{…\"title\":\"Fixture B\",\"url\":\"http://127.0.0.1:35497/b\",\"owned\":false}]}",
 "log": [ "{\"kind\":\"fired\",\"sub\":\"ev-…\",\"source\":\"birdman\",\"action\":\"prompt\"}" ],
 "afterReloadEventsTheHubReceived (page reloaded, tab to /c)": [ "url /c", "title Fixture C", "load /c" ],
 "closedEvent": { "type": "closed", "title": "Fixture C", "url": "http://127.0.0.1:…/c" },
 "toolActions": { "typed": { "method": "input" }, "clicked": { "method": "input" }, "evaluated": "typed by thebird / clicked", "submitted": { "navigated": true, "confirmed": true }, "closed": "the one tab opened" }
}
```

Embedded (web-xfce desktop serving Thebird in an iframe; the desktop tab is the one Birdman is active on; Chrome 158, same extension): the same run passed, with the events relayed through the desktop. The first navigation gave `url`, `title`, `load` for the fixture tab, the post-reload navigation `load`, `url`, `title`, and the close was heard. The page facts there differ in one respect: `crossOriginIsolated` is false and `SharedArrayBuffer` undefined in the embedded frame (the desktop is not itself cross-origin isolated, which an isolated iframe needs from its embedder); the shell, the hub and the agent turn all worked.

Firefox 162.0 (the build the Birdman agent downloaded to ~/.cache/birdman-firefox, headless, extension from `.output/firefox-mv2`): the same run passed, and the page facts match Chrome (cross-origin isolated, SharedArrayBuffer, OPFS, Web Locks, service worker control, engine ready; the terminal ran `echo shell-worker-ok > /workspace/witness.txt && cat /workspace/witness.txt` and the file was still there after the reload). The tool's click and type ran with `method: "script"` (Firefox has no trusted input) and the rest of the actions as in Chrome. One difference the events show: Firefox reports a navigation's first title as the address placeholder before the real title.

```json
"birdmanEventsTheHubReceived (Firefox, navigating the tab to /b)": [
  { "type": "url",   "value": "http://127.0.0.1:42019/b",  "title": "127.0.0.1:42019/b" },
  { "type": "title", "value": "127.0.0.1:42019/b",         "title": "127.0.0.1:42019/b" },
  { "type": "load",  "value": "http://127.0.0.1:42019/b",  "title": "127.0.0.1:42019/b" },
  { "type": "title", "value": "Fixture B",                 "title": "Fixture B" } ],
"log": [ "…\"kind\":\"fired\"…", "…\"kind\":\"fired\"…" ]
```

That is one wake per title event, so a subscription meant to wait for the real title filters on it (`filter: { type: "title", value: "Fixture B" }`). It is Firefox's tab title while loading (and, in a few Chrome runs, the same), reported faithfully by Birdman, not something thebird changes.

Found and fixed by these runs:

- A tab that Birdman held attached from before the page loaded (after a reload, the saved subscription's tab) had no session known to the listener, so its `load` events were dropped. The listener now attaches again to every tab Birdman lists as attached; Birdman answers with the same session.
- The first `load` after a navigation carried the previous page's title; it now carries the loaded address and the title only when the tab info matches it.
- The `attach` action only resolved a tab and did not attach it, so no events came from it; it now attaches.

Not witnessed: a real model turn (the stub drives all of these); the released v0.3.1 extension (every extension run here is the unreleased 0.3.2 build; the tab events come from Birdman commit a5d81a1, after v0.3.1).

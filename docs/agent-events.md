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

- The scheduled interval in the witness was 30 seconds rather than the ten minutes of the live request. The timer source takes any duration (30s, 10m, 2h, or daily HH:MM); the code path is the same.
- A subscription fires only while a gm session is alive in a tab. A reload of that tab resumes the session (witnessed). A fresh browser start does not: the subscription waits for gm -c. Request: specs/queue/gm-lib.md, item 10.
- Stage 2 of specs/agent-events.md is not done. The host sources (terminal output, file changes, feature and craft events, Birdman tab events) need a way to fire through the session's bus, and gm-lib does not give the host that bus. No thebird source is registered yet, so the agent is not offered sources that never fire. Request: specs/queue/gm-lib.md, item 9.
- An unconfirmed submit (no navigation and no confirm expression) waits until the run is interrupted. There is no default time limit, as specified; the tool description tells the agent to pass confirm for in-page forms.

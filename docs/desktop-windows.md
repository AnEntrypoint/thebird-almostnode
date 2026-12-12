# Opening thebird terminals and generated interfaces as desktop windows

Contract for web-xfce (and any other desktop). It extends docs/web-xfce-hooks.md (events and commands) and sits beside docs/craft-loader.md (craft apps).

## What a window is

Every interface the page registers carries a `url` a desktop can load in a frame or window, on the thebird origin. Loading the same site with an `embed` query makes it a bare window: no tab bar, side panel, settings or feature cards, and the content fills the viewport.

| Interface id | kind | window `url` | What it shows |
|---|---|---|---|
| `term:<key>` | terminal | `<site>/?embed=term` | a terminal with its own new shell session (the shell lives in the page's worker, so a window is a new session, not a view of `term:<key>`) |
| `panel:<name>` | panel | `<site>/?embed=panel:<name>` | the generated interface alone, hot-reloading from `/workspace/panels/<name>` |
| `site:<id>` | webserver | `<site>/sites/<id>/` | the registered folder |
| `port:<n>` | webserver | `<site>/__thebird/port/<n>/` | a server listening in the page (Node relay only) |
| `craft:<app>` | craft | `<site>/craft-live/<app>/<version>/index.html` | the running craft build (docs/craft-loader.md) |

A panel's registration also carries `html`, a complete srcdoc, for a desktop that prefers to render it itself. A panel that posts its height to its parent (`thebirdPanel.height`) only does so inside the page's own frame.

## Rules

- All windows are on the same origin as the main page, so they share the `/workspace` files (OPFS) and the craft cache, and a panel window sees an edit made in any terminal within a couple of seconds.
- An embedded page does not talk to the desktop: it sends no registrations or notifications (they come from the main page only), so a desktop never sees duplicates.
- Open a window by loading its `url`. To show the main page's own tile instead (`open`, `focus`, `close` commands in web-xfce-hooks.md), address it by interface id. `close` of the last terminal is refused; closing a window you opened is the desktop's own business.
- Each `?embed=term` page boots its own shell and engine (about a second warm, longer on a cold cache); keep the count of terminal windows small.
- The embed query changes nothing in the main page's state: layout and tabs live in its own storage and are not written by an embedded page.

## Registration timing

`interface.registered` for a terminal fires when its tab is created; for a panel when its files first appear (the page polls every 2 seconds); `interface.updated` fires with new `html` on each edit; `interface.removed` when the folder goes.

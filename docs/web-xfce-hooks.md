# web-xfce hooks: what thebird provides

The page posts messages to its embedding window (parent or opener, and a BroadcastChannel named `thebird-desktop` for same-origin windows). Every message carries `thebirdDesktop: 1`. Entry point: `web/desktop-bridge.js` (`desktop`), and the agent tool `thebird_desktop`.

## thebird to desktop (events)

- `interface.registered` / `interface.updated` { interface }: an interface that can be a desktop window. `interface` = `{ id, kind, title, url?, html? }`.
  - `panel:<name>`, kind `panel`: a widget the agent wrote under /workspace/panels; `html` is a complete srcdoc to render in a sandboxed iframe (updated on every edit). The srcdoc starts with a no-server guard: a `connect-src 'none'` policy and a `WebSocket` and `EventSource` that throw, because a panel has no server and a generated dev-server client (a hot-reload socket on `/ws`) otherwise retries against the host page's origin forever.
  - `port:<n>`, kind `webserver`: a server listening in any terminal tab, announced when it starts listening and removed when it stops, with nothing to register; `url` is `<site>/__thebird/port/<n>/` (the service worker serves it from the page that holds the server; the Node relay proxies real local ports there).
  - `craft:<app>`, kind `craft`: a craft app opened through the loader; `url` is the running build under `craft-live/`.
  - `term:<key>`, kind `terminal`.
- `interface.removed` { id }.
- `window.opened` / `window.focused` / `window.closed` { id }: after the page handled an open, focus or close command (from the desktop or from the agent tool).
- `notify` { notification: { title, body, level, at } }: sent when a server starts listening, a craft build fails or has a newer build ready, and when the agent calls `thebird_desktop notify`.

## desktop to thebird (commands)

Post `{ thebirdDesktop: 1, replyTo, op, id?, ... }` to the page window; the reply is `{ thebirdDesktop: 1, type: 'reply', replyTo, ok, result | error }`. Only the parent and opener are accepted.

- `op: 'list'` returns `{ interfaces }`.
- `op: 'open', id` shows the tile (or switches to the terminal tab); `'focus'` shows it and activates its tab; `'close'` hides it, or stops the server of a `port:<n>` interface. The last terminal cannot be closed (error reply).
- `op: 'notify', title, body, level` echoes a notification event.

- `fs` { request: { op, path, ... } }: one file operation on the page's file system (`/workspace` and the rest of the tree), the same operations as the agent's file tools: write (content or base64), mkdir, remove, rename, copy, stat, readBase64, list. The change is flushed to OPFS (`thebird-workspace/` at the origin, or `thebird-workspace--<id>/` when the page was opened with `?sandbox=<id>`: 1 to 40 letters, digits or dashes, anything else fails the page loudly; the shell worker and the embedded terminal and panel pages carry the param) before the reply, so a desktop on the same origin that reads OPFS sees it at once.

## Windows

Each registration has a `url` to load as a window; see docs/desktop-windows.md.

## Agent tool

`thebird_desktop` with action `list`, `get`, `open`, `focus`, `close`, `notify`: the same commands, so the agent can open a widget it just wrote. The agent's `list` leaves out any field longer than 200 characters (a panel's `html`) and shows its length as `<field>Chars`, so a list stays small however many panels exist; `get {id}` returns one interface whole, html included. The `list` op a desktop sends over the channel is unchanged and carries every field.

## Not provided

Moving or sizing the desktop window itself is the desktop's job. Hooks web-xfce needs beyond these should be named in its report; the dispatcher relays them.

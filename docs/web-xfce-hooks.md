# web-xfce hooks: what thebird provides

The page posts messages to its embedding window (parent or opener, and a BroadcastChannel named `thebird-desktop` for same-origin windows). Every message carries `thebirdDesktop: 1`. Entry point: `web/desktop-bridge.js` (`desktop`), and the agent tool `thebird_desktop`.

## thebird to desktop (events)

- `interface.registered` / `interface.updated` { interface }: an interface that can be a desktop window. `interface` = `{ id, kind, title, url?, html? }`.
  - `panel:<name>`, kind `panel`: a widget the agent wrote under /workspace/panels; `html` is a complete srcdoc to render in a sandboxed iframe (updated on every edit). The srcdoc starts with a no-server guard: a `connect-src 'none'` policy and a `WebSocket` and `EventSource` that throw, because a panel has no server and a generated dev-server client (a hot-reload socket on `/ws`) otherwise retries against the host page's origin forever.
  - `port:<n>`, kind `webserver`: a server listening in any terminal tab, announced when it starts listening and removed when it stops, with nothing to register; `url` is `<site>/__thebird/port/<n>/` (the service worker serves it from the page that holds the server, with every method, binary bodies, streams, cookies and redirects; what the shown page links to, loads or fetches by root-relative path or as `http://localhost:<n>/` goes to the same server; the Node relay proxies real local ports there).
  - `craft:<app>`, kind `craft`: a craft app opened through the loader; `url` is the running build under `craft-live/`.
  - `term:<key>`, kind `terminal`.
- `interface.removed` { id }.
- `window.opened` / `window.focused` / `window.closed` { id }: after the page handled an open, focus or close command (from the desktop or from the agent tool).
- `files.changed` { changes }: files under `/workspace` changed, whoever changed them; `changes` lists `{ type, path }`. A desktop that shows the workspace lists it again with `fs` { op: 'walk' }.
- `notify` { notification: { title, body, level, at } }: sent when a server starts listening, a craft build fails or has a newer build ready, and when the agent calls `thebird_desktop notify`.

## desktop to thebird (commands)

Post `{ thebirdDesktop: 1, replyTo, op, id?, ... }` to the page window; the reply is `{ thebirdDesktop: 1, type: 'reply', replyTo, ok, result | error }`. Only the parent and opener are accepted.

- `op: 'list'` returns `{ interfaces }`.
- `op: 'open', id` shows the tile (or switches to the terminal tab); `'focus'` shows it and activates its tab; `'close'` hides it, or stops the server of a `port:<n>` interface. The last terminal cannot be closed (error reply).
- `op: 'notify', title, body, level` echoes a notification event.

- `fs` { request: { op, path, ... } }: one file operation on the page's file system (`/workspace` and the rest of the tree), the same operations as the agent's file tools: write (content or base64), mkdir, remove, rename, copy, stat, readBase64, list, walk (every file and folder below a path; `includeStats` adds sizes and times, `closed` names folders to list without their content). The files are on the disk of the Linux machine ([linux.md](linux.md#files)), so a desktop reads them through this operation and not from OPFS. `?sandbox=<id>` (1 to 40 letters, digits or dashes, anything else fails the page) chooses the machine; the embedded terminal and panel pages carry it.

## Freddie owner state (`freddie-tunnel`)

Freddie runs in one tab per sandbox, so the page that hosts it for an embedding window (web-xfce's engine frame) tells its parent where Freddie is: `{ ns: "freddie-tunnel", kind: "owner", state, sandbox, message? }`, posted to `parent` with target origin `*` once right after `{ ns: "freddie-tunnel", kind: "ready" }` (the current state) and again on every change. `sandbox` is the sandbox id (`default` when the address has none); `message` is the text to show and is present for `busy`, `moved` and `failed`. A desktop offers "Use Freddie here" only in the states marked below, and takes over by posting `{ ns: "freddie-tunnel", kind: "takeover" }` to the page.

| `state` | Meaning | "Use Freddie here" |
|---|---|---|
| `none` | this page has not started Freddie yet | no |
| `warm` | this page hosts Freddie only because it prewarmed it (its own idle start, no Freddie request served yet); it hands Freddie to a tab that opens Freddie, and turns `here` on its first served request | no |
| `here` | this page hosts Freddie and has served it | no |
| `busy` | another tab on the sandbox hosts Freddie and this page's requests are refused with `message` | yes |
| `moved` | this page hosted Freddie until another tab took it over; its Freddie window shows Reconnecting and `message` says how to take it back | yes, it takes Freddie back |
| `yielded` | this page only prewarmed Freddie and handed it to a tab that opened it; nothing to tell the user | yes |
| `asking` | a takeover is waiting for the other tab to finish its writes and let go (at most 15 s); it ends in `here`, or in `busy` with a message that the other tab did not let go | no, one is under way |
| `failed` | Freddie did not start for another reason; `message` is the error | no |

A page with a parent starts Freddie by itself on idle right after `ready`, as a prewarm, and every tunnel `request` counts as opening Freddie, so a desktop needs no request of its own to warm the host: a request it sends and aborts at once is not counted as use once the abort arrives, but it still asks a `warm` tab to hand Freddie over. `postFreddieOwner` in `web/freddie-page.js` sends the messages; the takeover itself is described in docs/freddie-page-host.md.

## Windows

Each registration has a `url` to load as a window; see docs/desktop-windows.md.

## Agent tool

`thebird_desktop` with action `list`, `get`, `open`, `focus`, `close`, `notify`: the same commands, so the agent can open a widget it just wrote. The agent's `list` leaves out any field longer than 200 characters (a panel's `html`) and shows its length as `<field>Chars`, so a list stays small however many panels exist; `get {id}` returns one interface whole, html included. The `list` op a desktop sends over the channel is unchanged and carries every field.

## Not provided

Moving or sizing the desktop window itself is the desktop's job. Hooks web-xfce needs beyond these should be named in its report; the dispatcher relays them.

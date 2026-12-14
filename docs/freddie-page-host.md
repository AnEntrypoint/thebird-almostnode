# Freddie page host

The Freddie harness runs in the page, over thebird's own file system and shell. No server is involved, so the hosted Pages site can carry it.

## Pieces

- `web/freddie/runtime-thebird.js` is one table, runtime key to source, that Freddie installs once (`installRuntime`) before any of its modules load: path, crypto, buffer, os and url come from thebird's shims, `fs/promises` is `stat`, `lstat`, `realpath`, `mkdir` and `opendir` over `fsOp`, and `process`, `timers/promises` and `AsyncLocalStorage` are page-owned. Every name outside those rows (the rest of `fs`, `fs/promises`, `child_process`, `module`) throws a message that names the provider to use. `web/freddie/install.js` does the installing and is the first import of the bundle.
- The in-page `fs`, `child_process` and `process` shims of `web/shims` and `web/engine/shims` are not reused for the runtime: `shims/fs.js` is a synchronous cache hydrated and flushed only by the shell worker (the page reaches that store through `fsOp`, a second copy in the page would be empty and stale), `engine/shims/child_process.js` runs on the engine, and `engine/shims/process.js` adds an EventEmitter (10.6 KB more in the bundle) and Node defaults (`env`, `version`, a logging `cwd()`) that the page process must override.
- `web/freddie/host-fs.js` holds what the runtime's `fs/promises` and `ThebirdFileSystem` both derive from `fsOp` results: the workspace root, the entry type of a `stat` and the entries of a `list`.
- `web/freddie/plugins.js` holds the three capability providers: `ThebirdFileSystem` (`ctx.fs`, over the host's `fsOp`; its write and edit guards, literal-edit matcher and line-ending handling are `@freddie/freddie-fs`'s `text-edit`, the same code `LocalFileSystem` runs), `ThebirdShell` (`ctx.shell`, over the host's `bash`) and `PageCredentials` (`ctx.credentials`, the key from `window.THEBIRD_GM`). The host object is the gm page host (`globalThis.THEBIRD_GM_HOST`), whose `fsOp` and `bash` the gm host already builds from the shell worker client; it is provided to the tree as the `thebirdHost` service.
- `web/freddie/roster.js` is the plugin roster, two id lists plus a name rule and a config table (`PAGE_PLUGINS` is derived from the page-owned ids); `web/freddie/host.js` boots it with Freddie's Loader, whose `internal` import is a static name-to-module map, and exposes `prompt(text)`.
- `scripts/vendor-freddie.mjs` bundles all of that with a Freddie checkout (`FREDDIE_REPO`, default `../freddie`) into `web/vendor/freddie/host.js` and writes `manifest.json` with the Freddie commit, the roster, the runtime modules the bundle reads and the bundle size. `FREDDIE_VENDOR_MINIFY=0` builds an unminified bundle for debugging.
- `web/freddie-page.js` loads the bundle on first use; `globalThis.THEBIRD_FREDDIE.start()` on the primary terminal page returns the running host.

## Roster

`llm`, `session`, `agent`, `agent-default-model`, `credentials`, `tools`, `system-prompt`, `fs`, `fs-observation-policy`, `tool-fs`, `shell`, `shell-env`, `tool-bash`, `agent-loop`, `agent-gm`. Left out because they need Node: `subprocess-local`, the landlock sandbox, `attachment-local`, `tool-fs-search`, OpenTelemetry, `session-query-sqlite` and the chokidar watchers.

## Serving the Freddie web UI (`start({ ui: true })`)

With `ui: true` the host adds 14 entries to the roster, 29 in all (bundle 764,616 bytes minified; the 15-entry headless roster is 652,580): the page providers `PageStorage` (`storageDomain`, Freddie's own unit format in one JSON file per unit), `PageSessionPersistence` (`PersistenceCoordinator` over the JSONL log format of `freddie-session-persistence-jsonl`, one file per session), `PageAttachments` (one file per image), `PageSettings` (`ctx.settings`, one `settings.json` document, which is what answers the UI's `settings.*` calls) and `PageModelCatalog` (registers the one configured provider and model with `llm`, so the UI's model list and `routeServed` accept it; turns still run through agent-gm), the thebird-backed tool `PageDesktopTool` (`thebird_desktop`, over the `desktop` bridge: list, open, focus, close, notify), and Freddie's own `session-projection`, `subagent`, `session-query` (the base engine, no sqlite), `terminal`, `user-questions`, `directory-picker-browse`, `workspace` and `host-apiproxy` (`nativeOpen: false`). The runtime's `fs/promises` rows (workspace and the directory picker use them), `timers-promises` and `os.homedir() = /workspace` serve these.

All four read and write through `thebirdHost.store`, which `web/freddie-page.js` opens as `openFreddieStore()` (`web/freddie/store.js`): the OPFS folder `thebird-freddie` at the origin, or `thebird-freddie--<id>` for `?sandbox=<id>` (`freddieMount` in `web/shims/sandbox.js`, beside the workspace folder, so two sandboxes never see each other's sessions, workspaces or settings; web-xfce deletes both folders with the sandbox). `createStore(root)` is the same code over any directory handle; `test/support/fake-opfs.mjs` gives it an in-memory one.

The host returns `fetch(request)`, Freddie's own `toFetchHandler(apiProxy)`: the unary `/api/<method>` calls and the `/api/events.mux` and `/api/events.host` SSE streams are the Freddie wire, served in the page. `listenFreddieTunnel` (`web/freddie-page.js`, installed by `createFreddieBridge` when the page has a parent) answers `freddie-tunnel` postMessages from the parent: `request` becomes a `Request`, the response comes back as `head`, `chunk` (transferred bytes), `end` or `fail`, and `abort` cancels it. The page tells its parent `{ns: "freddie-tunnel", kind: "ready"}` once it listens. The UI side is web-xfce's `web/js/freddie-ui-transport.mjs`; the relay between the two frames is `web/js/freddie-tunnel.mjs` (see web-xfce docs/freddie-host.md).

## Limits

- The store appends to a session log through `createWritable({ keepExistingData: true })`, which copies the file each time, and runs on the page's main thread; a very long session pays for that on every flushed batch.
- The typert controllers (`commands`, `dynamicCordisRunner`, `sessionArtifacts`, `workspaceFiles`, terminal, job and plugin-manager) need Freddie's typert registry, gateway and connection, which the page does not run, so those calls answer 404: the Files and Artifacts tabs and the command and plugin inventories report an error. Chat, workspaces, sessions, settings, the directory picker and model selection work. The `settings.*` and `credentials.*` calls are the legacy `apiProxy` routes, not typert; credentials stay owned by the page (`credentials.set` is refused).
- Only the primary Thebird page hosts the tunnel; a second host page would have its own sessions.
- `AsyncLocalStorage` is a store held until the operation settles (`web/freddie/async-local-storage.js`); one agent turn at a time is correct, concurrent agents in one page can see each other's initiator.
- A background shell command is refused; `timeoutMs` is `0` when the model sets none, which means no limit.
- `@freddie/node-addon-landlock-run` is replaced by `web/freddie/stubs/landlock-run.js`, because `tool-bash` imports the sandbox vocabulary from the package index that also holds the Node provider.

## Check

`test/freddie-ui-host.test.mjs` boots the `ui` roster and drives the web API over `fetch`: `host.describe`, `workspace.create`, `session.create`, `session.prompt`, and the `events.mux` stream, with a scripted `write` and `thebird_desktop` call.

`test/freddie-persistence.test.mjs` boots the `ui` roster twice over one fake OPFS folder: the session, its history, the workspace and a `settings.update` come back after the second boot, and a boot over another folder sees none of them.

`test/freddie-fs.test.mjs` drives `ctx.fs` of the bundled page host through guarded writes, stale and ambiguous edits, CRLF edits and listings over a temporary directory.

`test/freddie-host.test.mjs` boots the bundle under Node against `test/support/stub-openai.mjs` and a temporary directory standing in for the workspace, and asserts a `write` and a `bash` tool call through the providers.

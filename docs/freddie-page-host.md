# Freddie page host

The Freddie harness runs in the page, over thebird's own file system and shell. No server is involved, so the hosted Pages site can carry it.

## Pieces

- `web/freddie/runtime-thebird.js` is the runtime object Freddie installs once (`installRuntime`) before any of its modules load: path, crypto, buffer, os, url and a page `process` come from thebird's shims; `fs`, `fs/promises` and `child_process` throw a message that names the provider to use. `web/freddie/install.js` does the installing and is the first import of the bundle.
- `web/freddie/plugins.js` holds the three capability providers: `ThebirdFileSystem` (`ctx.fs`, over the host's `fsOp`), `ThebirdShell` (`ctx.shell`, over the host's `bash`) and `PageCredentials` (`ctx.credentials`, the key from `window.THEBIRD_GM`). The host object is the gm page host (`globalThis.THEBIRD_GM_HOST`), provided to the tree as the `thebirdHost` service.
- `web/freddie/roster.js` is the plugin roster; `web/freddie/host.js` boots it with Freddie's Loader, whose `internal` import is a static name-to-module map, and exposes `prompt(text)`.
- `scripts/vendor-freddie.mjs` bundles all of that with a Freddie checkout (`FREDDIE_REPO`, default `../freddie`) into `web/vendor/freddie/host.js` and writes `manifest.json` with the Freddie commit, the roster, the runtime modules the bundle reads and the bundle size. `FREDDIE_VENDOR_MINIFY=0` builds an unminified bundle for debugging.
- `web/freddie-page.js` loads the bundle on first use; `globalThis.THEBIRD_FREDDIE.start()` on the primary terminal page returns the running host.

## Roster

`llm`, `session`, `agent`, `agent-default-model`, `credentials`, `tools`, `system-prompt`, `fs`, `fs-observation-policy`, `tool-fs`, `shell`, `shell-env`, `tool-bash`, `agent-loop`, `agent-gm`. Left out because they need Node: `subprocess-local`, the landlock sandbox, `attachment-local`, `tool-fs-search`, OpenTelemetry, `session-query-sqlite` and the chokidar watchers.

## Limits

- `AsyncLocalStorage` is a store held until the operation settles (`web/freddie/async-local-storage.js`); one agent turn at a time is correct, concurrent agents in one page can see each other's initiator.
- A background shell command is refused; `timeoutMs` is `0` when the model sets none, which means no limit.
- `@freddie/node-addon-landlock-run` is replaced by `web/freddie/stubs/landlock-run.js`, because `tool-bash` imports the sandbox vocabulary from the package index that also holds the Node provider.

## Check

`test/freddie-host.test.mjs` boots the bundle under Node against `test/support/stub-openai.mjs` and a temporary directory standing in for the workspace, and asserts a `write` and a `bash` tool call through the providers.

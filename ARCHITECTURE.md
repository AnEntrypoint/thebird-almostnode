## Flow

```
web/terminal.js -> web/pty-adapter.js -> web/shell-client.js -> postMessage -> web/shell-worker.js
       -> web/bash-shell.js -> web/node-engine.js (just-bash over the web/engine runtime, one WorkspaceFS)
       -> node, qjs, npm, npx, and the page builtins (git, sqlite3, python3, pip, curl, wget, fx, playwriter, feature)
```

The shell is just-bash, a bash written in JavaScript, built in `web/node-engine.js` over `web/node-fs.js`. `WorkspaceFS` extends the engine's `VirtualFS` and delegates every method to `web/shims/fs.js`, so the shell, `node`, `npm` and the page builtins read and write one OPFS-backed tree with nothing mirrored or synced. almostnode 0.2.14 supplies the Node 20 emulation that `node`, `qjs`, `npm` and `npx` run on. The builtins are registered as just-bash custom commands, so they work in pipes and redirects.

State carries across lines through a trailer command, `__thebird_state $?`, that records the working directory, the environment and the exit status. The next line is prefixed with `(exit N)` when the previous status was not zero, so `$?` carries from one line to the next. Functions and aliases do not persist across lines.

The worker posts each reply as `{ id, ok, result }` or `{ id, ok: false, error }`. The result carries the output, the notes and the cancel text. A command's output is delivered when the command ends; there is no streaming from inside a long command.

Lines typed while a command runs wait in a queue and run in order. Ctrl-C while busy drops the queue and aborts the run's `AbortController`, which `curl`, `wget`, `sqlite3`, `node` and `fx` honour. `python3` and `pip` run in `web/python-worker.js`, a nested worker that holds Pyodide. Ctrl-C terminates that worker, which stops a busy script and abandons pip's requests. A cancel loses Python's in-memory state: globals, imports, packages installed by earlier `pip` runs, and files outside `/workspace`. Files a cancelled script wrote to `/workspace` are not kept, because the shell takes Python's writes only when a run finishes. The next `python3` starts Pyodide again.

The prompt shows the working directory, read back from the engine after each run.

## Component map

| File | Role |
| --- | --- |
| `bin/thebird-relay.js` | Node entry point; reads `--port` and `--host`, starts the server. |
| `src/relay.js` | Node static server on 127.0.0.1 (see Relay). |
| `web/terminal.html` | Page markup: the full-window `#terminal` element, the xterm stylesheet and an empty favicon. |
| `web/terminal.js` | Page logic: creates the xterm.js terminal with its fit addon and the DOM renderer (the WebGL addon paints black on some GPU stacks), connects it to the adapter, handles `?run`, wires the fx host, and sets `data-engine`, `data-busy`, `data-done` and `data-renderer` on the body. |
| `web/pty-adapter.js` | PTY-style adapter: keystrokes and paste in, output bytes out. Keeps the input line, cursor, history, Tab, the Ctrl keys and the run queue; `resize` sends the column and row count to the shell as the COLUMNS and LINES shell variables. |
| `web/shell-client.js` | Page-side client for the worker: `run`, `complete`, `cwd`, `cancel`, `onOutput`, `ready`, plus `fsOp`, `tool`, `bridge`, `background` and `hasServer` for the fx host and the site bridge. Its `cancel` sets the shared cancel word on an isolated page and replaces the worker if a cancelled run does not answer within 1.5 s. |
| `web/shell-worker.js` | Web Worker: hydrates OPFS, creates the shell and the engine, answers the page's requests, flushes OPFS. |
| `web/bash-shell.js` | The shell: heredoc and quote continuation, the job table for `&`, `jobs` and `wait`, a `cd` fast path, and one `engine.exec` per line. |
| `web/node-engine.js` | `createEngine`: just-bash with `VirtualFSAdapter(WorkspaceFS)`, the custom commands, `fork` for background jobs, `request` for the loopback bridge to servers. |
| `web/node-fs.js` | `WorkspaceFS`, a `VirtualFS` that delegates to `web/shims/fs.js`. |
| `web/node-run.js` | `node` and `qjs`: script files, `-e`, `-p`, `-v` and stdin scripts run on the engine's `Runtime`. A run ends after two quiet 30 ms ticks with no pending timers or fetches (`web/node-activity.js`); `process.exit` ends it with that code; an unhandled rejection prints `Uncaught ...` and exits 1. |
| `web/node-activity.js` | Patches `setTimeout`, `clearTimeout` and `fetch` and attributes pending work to per-run scopes. |
| `web/node-npm.js` | `npm` and `npx` over the in-page installer: `init`, `install`, `ci`, `prune`, `uninstall`, `update`, `outdated`, `ls`, `run`, `start`, `test`, `view`, `pkg`, `config`, `root`, `prefix`, `bin` and `exec`. `npx` caches packages under `/workspace/.thebird/npx/`. Installs fetch from the registry in `.npmrc`, registry.npmjs.org by default. |
| `web/npm-semver.js`, `web/npm-registry.js`, `web/npm-spec.js`, `web/npm-tree.js`, `web/npm-tar.js`, `web/npm-install.js` | The installer: semver 7 port, registry and `.npmrc`, spec classification, ideal-tree resolution, tarball unpacking with integrity checks, and the node_modules and lockfile writer. |
| `web/node-builtins.js` | Extra Node built-in modules and `process` fields added to the engine's registry before each run. |
| `web/node-util.js` | The `util` additions the engine lacks: `inspect.colors` and `inspect.styles`, `styleText`, `parseArgs`, `isDeepStrictEqual`, `aborted` and the system error helpers. |
| `web/node-server.js` | `startBackgroundServer`: writes the files of a hosted site and runs its entry in a forked engine so the server outlives the call. |
| `web/local-servers.js` | Registry of servers listening inside the engine, so `curl` reaches `http://localhost:<port>/`. |
| `web/sqlite-in-page.js` | `sqlite3` over sql.js. |
| `web/python-in-page.js` | `python3` and `pip` builtins: they forward to the Python worker, sync `/workspace` with it, and terminate it on cancel. |
| `web/python-worker.js` | Web Worker that holds Pyodide, runs `python3` scripts and installs pure packages with micropip. |
| `web/fx-in-page.js` | `fx` builtin in the shell worker: `--version`, `--help`, `check`, `sessions`, `-p <prompt>`, `-c`, `--resume`, and a bare `fx`, which asks the page to take over the terminal through `page.takeover` in `web/page-link.js`. |
| `web/fx-page.js` | Page side of the `fx` requests that need the page: `check`, `sessions` and `prompt`. |
| `web/fx-agent.js` | `createFxSession`: the libfx-style engine from `web/fx-engine.js` with the host tools, a provider from `web/fx-provider.js`, and a session saved after each turn through `web/fx-session.js`. |
| `web/fx-engine.js` | `createFxEngine`: the agent loop over `libfx`'s surface, with turns, events, steering, follow-ups and checkpoints; no third-party agent library. |
| `web/fx-host-tools.js` | The agent's tools, named as in gmfx: `read_file`, `write_file`, `edit_file`, `glob_files`, `grep_files`, `Bash`, `AskUserQuestion`, `thebird_pane`, `thebird_run`, `thebird_ports`, `thebird_register`, `thebird_unregister` and `run_code`, whose body calls `fx.<verb>(args)`. |
| `web/fx-subagent.js` | The gmfx `Agent` tool and its `coder`, `explore` and `plan` profiles. A created agent runs its own engine with `run_code` as its only tool, narrowed by the profile; reports come back as the Agent result, or later through `deliver` when `run_in_background` is set. |
| `web/fx-run-code.js`, `web/fx-code-source.js`, `web/fx-code-runner.js` | `run_code`: the page dispatches verbs and enforces the optional deadline, the worker runs the body on the almostnode engine with `fx`, `fx/<verb>` and `require`, and the console text is shared. |
| `web/fx-host.js` | The host the tools call: `bash` through a second tool shell in the worker, file operations through `web/fx-fs-ops.js`. |
| `web/panel-host.js` | The live panel host: every folder under `/workspace/panels` that holds an `index.html` is mounted in `#panels` as a sandboxed (`allow-scripts`) iframe whose `srcdoc` inlines the folder's stylesheet and script, polled every 2 s so an edit reloads the panel and a removed folder removes it. |
| `web/fx-markdown.js` | gmfx's assistant markdown presentation: block parser, inline renderer, tables, code panels with syntax highlighting, wrapping, and a chunk-invariant stream. |
| `web/fx-transcript.js`, `web/fx-transcript-format.js` | gmfx's transcript blocks: user card, grouped tool rows redrawn in place, notices, the thinking row and the gaps between blocks. |
| `web/fx-input.js`, `web/fx-commands.js`, `web/fx-footer.js` | gmfx's line editor and key parser, slash-command table, and the status, hint, steering and menu rows. |
| `web/fx-tui.js` | The inline terminal UI of a bare `fx`: it wires the editor, transcript, markdown stream and footer to a session, keeps history in `thebird.fx.history`, runs the slash commands the browser supports (`/help`, `/new`, `/reset`, `/resume`, `/model`, `/effort`, `/status`, `/usage`, `/context`, `/copy`, `/permissions`, `/version`, `/exit`) and says so for the rest of gmfx's table. While a turn runs it draws no prompt frame, so the transcript can redraw tool rows in place; Ctrl-C interrupts and a plain line is a steer. |
| `web/fx-provider.js`, `web/fx-capabilities.js`, `web/fx-session.js`, `web/fx-status.js`, `web/fx-headless.js`, `web/fx-ask.js` | Provider resolution and streaming from `window.THEBIRD_FX`, the system prompt, session storage, the status snapshot, the one-shot runner, and the `AskUserQuestion` tool's page prompt. |
| `web/rpc.js` | The one messaging kernel. `link(port, table, { gate })` wraps any Worker, worker scope or MessagePort in a symmetric peer: `peer.name(...args)` is a call that resolves with the other side's `table.name`, a trailing `AbortSignal` cancels it on both sides, `peer.post.name(...)` is a call with no reply, `peer.close(error, settle)` ends it and rejects what is pending, and a `gate` holds outgoing messages until the other side is up. The shell worker, the Python worker, the page's requests, takeover and feature calls, and the service worker's bridge to background servers all use it; none has its own message shapes. |
| `web/mcp-core.js` | The thebird MCP once: `mcpServer({ info, tools })` turns a table of `{ description, input, run }` into JSON-RPC initialize, tool listing and tool calls (batches, notifications, tool errors), and `thebirdHub` holds the latest page snapshot and defines `thebird_pane`, `thebird_run` and `thebird_ports`. The Node host (`src/thebird-mcp.js`), the Pages service worker and the fx tools of the same names all use it. |
| `web/page-link.js` | The worker's link to the page: `page.request`, `page.takeover`, `page.feature` and the fire-and-forget `page.post.output`, `page.post.stage` and `page.post.ready`. |
| `web/engine/` | The in-page Node runtime: module loader, virtual file tree, Node built-in shims and the ES module transform, as plain repo-owned JS. |
| `web/vendor/engine-deps/` | Generated by `scripts/vendor-engine-deps.mjs`: just-bash 2.14.5, readable-stream and pako in one ES module, with `manifest.json`. |
| `web/vendor/sqlite/` | Generated by `scripts/vendor-sqlite.mjs`: sql.js 1.17.0 and its wasm, with `manifest.json`. |
| `web/vendor/floosie/browser.js` | Bare JS browser build of floosie. No page module imports it, so the Pages artifact leaves it out. |
| `web/shims/fs.js` | Synchronous in-memory tree hydrated from and flushed to OPFS. |
| `web/shims/fs-promises.js` | Promise wrappers over `fs.js`. |
| `web/shims/path.js` | `posix` path functions. |
| `web/shims/buffer.js` | `Buffer` over `Uint8Array`. |
| `web/shims/crypto.js` | `createHash` (sha1, sha256), `randomBytes`, `randomUUID`. |
| `web/vendor/acorn.mjs` | Vendored parser used by the commit gate. |
| `scripts/browser-driver.mjs` | Drives headless Chromium for the witness. |
| `scripts/lint-comments.mjs`, `scripts/lint-architecture.mjs`, `scripts/witness.mjs` | Lints and the browser witness (see Checks). |

## Command timeout

There is no default command limit. `createShell` in `web/bash-shell.js` takes an optional `commandTimeoutMs`; when it is absent a line runs until it ends or is cancelled, and the page builtins receive no `timeoutMs`. `page.request` in `web/page-link.js`, the fx Bash tool and `run_code` likewise start no timer unless the caller passes a timeout.

The earlier default of 900 s cut real work: a long install or a server start that never returned ended with `error: resource limit exceeded: execution timeout (900s)` and lost the fx turn. The first cold `python3` or `pip` call can take over 500 s under contention, so any fixed default is wrong for some user, and Ctrl-C is the limit instead.

The witness checks the expiry through the component's own window: the terminal page takes a `commandTimeoutMs` URL parameter, the shell worker passes it to `createShell`, and one-second sleeps are cut at a 10 s window with `execution timeout (10s)`. The witness also checks that `web/bash-shell.js` has no default value for it.

## In-page builtins

| Builtin | Backing | Scope and limits |
| --- | --- | --- |
| `node`, `qjs` | the in-page runtime, a Node 20 emulator in JavaScript (`web/node-run.js`) | `node <script>`, `node -e`, `node -p`, `node -v` and stdin scripts, with CommonJS and ES modules over the workspace. `node` with no arguments (the REPL) is unavailable. `qjs -e <code>` evaluates the code and prints its last value, and reports an exception as `name: message` with exit 1. No native addons and no real child processes. A script that starts a server returns at once and the server stays up. |
| `npm`, `npx` | the in-page installer (`web/node-npm.js` and the installer modules listed above) | `init`, `install`, `ci`, `prune`, `uninstall`, `update`, `outdated`, `ls`, `run`, `start`, `test`, `view`, `pkg`, `config`, `root`, `prefix`, `bin` and `exec`; `npx <package>` caches under `/workspace/.thebird/npx/`. Packages come from the `.npmrc` registry, registry.npmjs.org by default, into a nested `node_modules` with `package-lock.json`. Lifecycle scripts do not run and native packages cannot load. |
| `sqlite3` | sql.js 1.17.0 over the vendored wasm (`web/sqlite-in-page.js`) | `sqlite3 [options] FILE [SQL...]`, with `-header`, `-csv`, `-json`, `-line`, `-column`, `-separator`, `-cmd`, and the dot commands `.tables`, `.schema`, `.headers`, `.mode`, `.dump` and `.read`. The first positional argument is always the database file; use `:memory:` for none. The file is written back only when the database changed. |
| `git` | isomorphic-git 1.44.11 (`web/vendor/isomorphic-git.mjs`), run in the page through `web/git-program.js` on `web/git-native.js` | `init`, `status` (porcelain v1 after a `## <branch>` line), `log [-n N]`, `diff` (working tree against HEAD, no hunk headers), `add`, `commit -m`, local `branch`, `checkout` and `checkout -b`. `--version` reports the library version. No remotes, `push`, `fetch`, `pull`, stash or path checkout. `.thebird/` is excluded from the index. |
| `python3` | Pyodide 314.0.7 core, unpacked in the page from the stripped bundle `pyodide-minimal.br` (`web/python-bundle.js`, brotli decoder `web/vendor/brotli/`) | `-c <code>` or `<file>`. The bundle is fetched and decoded on the first call. Each file's SHA-256 is checked against the bundle manifest and the core files against pins. Pyodide starts in `web/python-worker.js`. `/workspace` is mirrored into Pyodide's memory filesystem in that worker: before a call the shell sends the paths and the files whose revision (`revisionOf` in `web/shims/fs.js`) changed; after it the worker compares every Pyodide file with its mirror and returns the changed, new and deleted files, which the shell writes back. Errors show the output and summary with URLs removed. |
| `pip` | micropip 0.11.1 from the jsDelivr CDN, pinned to `v314.0.7` | `pip install <name>...`. Plain names only; version specifiers and URLs are refused. Names in the lock inside the bundle (`pyodide-lock.json`) are refused with `is part of the Pyodide package set`, because the bundle has no wheels for them. Pure wheels come from PyPI. Installed packages live in the Python worker's memory and are not written to OPFS. A cancel terminates that worker, so they are gone until installed again. |
| `curl`, `wget` | `fetch` in the shell worker (`web/curl-in-page.js`), with `web/local-servers.js` for loopback ports | `parseFetchArgs` in `web/curl-in-page.js` reads short clusters and long forms: `curl` takes `-s`, `-S`, `-f`, `-L`, `-k`, `-O`, `-o file` (`-o -` or `-o-` is stdout); `wget` takes `-q`, `-O file` (`-O-` or `-O -` is stdout) and fails with exit 8 on an HTTP error. A flag the page cannot honour is refused with the command to use instead. Only hosts that send CORS headers to the page, and servers listening inside the engine, are reachable. |
| `fx` | `web/fx-engine.js`, `web/fx-provider.js` and `web/fx-agent.js`, no vendored agent library | `fx` with no arguments opens the agent TUI in the page, `fx -p <prompt>` runs one turn and prints the answer, `fx -c` and `fx --resume <id>` continue a session, `fx sessions` lists them, `fx check` verifies the settings, and `fx --version` and `fx --help` print the surface. The model comes from `window.THEBIRD_FX` (`apiKey`, `model`, `provider`, `baseUrl`, `thinking`); there is no default provider or host, and `fx` makes no request until Base URL and model are saved in Settings. The provider is `{name, baseUrl, protocol, models}`, with protocol `openai-chat-completions` or `anthropic-messages`. No credential is committed or written to OPFS. Sessions are JSON files under `/workspace/.fx/sessions/`. |
| `playwriter`, `feature` | `web/playwriter-in-page.js`, `web/features.js` | `playwriter` drives other tabs through the Birdman extension over CDP; `feature '<json>'` applies a visible-feature request to `window.THEBIRD_FEATURES`. |

`which`, `command -v` and `type` agree for every command the engine registers, the page builtins included: `which` is a custom command in `web/node-engine.js` that prints a registered name as `/usr/bin/<name>` and exits 1 for any other, and just-bash's `command -v` and `type` read the same registry. They report each in-page builtin as a command at `/usr/bin/<name>`. The shell is just-bash, not GNU bash: `ls -l` prints fixed permissions, owner and times and no symlink targets (`ls -F` marks links with `@`), output of a command appears when it ends, and `type -t` reports `file` for builtins.

The shell keeps a job table for background `&` lines.

Background jobs run in the page shell. `cmd &` runs the line on a forked engine without waiting and prints its job number; `jobs` lists the job table and `wait` waits for the named jobs, or for all of them. Witnessed by group 130 (job-table). A command the engine does not have, such as `ruby` (a host binary that is not in the page), exits 127.

## Commit gate

`git commit -m` runs `web/commit-gate.js` before committing. Each check is named in the refusal:

- `index`: no staged copy differs from the working tree.
- `staged`: something is staged.
- `syntax`: each committed `.js`, `.mjs` or `.cjs` parses with the vendored acorn, as a module (`.cjs` as a script).
- `ascii`: each committed text file is ASCII. Binary files are skipped when a NUL byte appears in the first 8000 bytes.
- `docs`: `README.md`, `AGENTS.md`, `ARCHITECTURE.md` and `DESIGN.md` are in the commit, and each backticked repo path in them exists in the commit.
- `smoke`: a file round trip, and a git blob hash of a fixed payload that matches git's. A changed payload hashes differently. The scratch directory `.thebird/gate-smoke` is removed afterwards.

The gate does not judge meaning or behaviour, does not check doc claims beyond path existence, and does not check CommonJS-only constructs in `.js` files. It lists these in `NOT_COVERED`. The commit is made as the author set in `web/git-program.js`.

## OPFS shim

`web/shims/fs.js` is a synchronous in-memory tree. `hydrate()` loads it from OPFS at start, and `flushFs()` writes dirty files back after each worker message. Writes are write-behind, so each reply waits for the flush.

Symlinks are link entries. Reads, writes, `stat`, `readdir`, `open` and `realpath` follow them up to 40 levels. `lstat`, `readlink`, `unlink`, `rm` and `rename` act on the link itself. The link table is `/.thebird/links.json`.

`fs.watch` is a no-op, and there are no file modes or locks. `fs-promises.js` wraps the same calls in promises.

## Relay

`src/relay.js` serves the page and the thebird API on one origin. It binds `127.0.0.1` by default, and `--port` and `--host` change that. The API is `createThebirdHandler` from `src/web-host.js`, the same handler the canonical host uses, so `/__thebird/state`, `/__thebird/mcp/thebird`, `/__thebird/registry` (GET, POST, DELETE), `/__thebird/events`, `/__thebird/progress`, `/sites/<id>/` and `/__thebird/port/<port>/` behave the same on both. `/` serves `web/terminal.html`, `/web/*` serves files under `web/` (paths that leave `web/` are refused), and anything else is 404. Other methods on a static path get 405 with `Allow: GET, HEAD`. `npm start` (`scripts/start-thebird.mjs`) also starts the canonical host through `src/web-host-manager.js`, building `_site` first when it is missing or older than the web sources.

Every response carries `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, so the page is cross-origin isolated. A static host serving the page needs the same two headers.



## Vendored and generated files

- Committed bundles: `web/vendor/acorn.mjs` and `web/vendor/isomorphic-git.mjs`. They keep their upstream comments and are not edited.
- Pyodide is not vendored or generated: the page fetches the stripped bundle at run time, and the witness reads the Pyodide 314.0.7 lock from its pinned jsDelivr URL (`https://cdn.jsdelivr.net/pyodide/v314.0.7/full/pyodide-lock.json`) and checks its SHA-256 before it reads micropip from it.
- Committed and generated: `web/vendor/engine-deps/` and `web/vendor/sqlite/` by `scripts/engine-bundle.mjs` (driven by `scripts/vendor-engine-deps.mjs` and `scripts/vendor-sqlite.mjs`). The inputs are `scripts/engine-pin/package.json` and its lockfile; the build runs `npm ci --ignore-scripts` in a temporary directory, bundles with the pinned esbuild into one minified ES module, aliases `node:zlib` to a pako shim, and fails on a static `node:` import or a `require` of a Node built-in. `manifest.json` records each file's SHA-256 and the lockfile integrity of every package; `--verify` rebuilds nothing and checks the committed files against it. The almostnode entry imports from the package's TypeScript sources and not its dist build, because the two builds hold separate http server registries.
- Committed and generated: `web/vendor/floosie/` from `scripts/vendor-floosie.mjs`, a bare JS browser bundle from floosie `main` with no `node:` imports. No page module imports it. `manifest.json` records the floosie commit and the bundle SHA-256. Pages rebuilds it from floosie `main` on each deploy.
- Committed third-party, unmodified: `web/vendor/brotli/` holds `brotli-dec-wasm` 2.3.2 from npm (`brotli_dec_wasm.js` and `brotli_dec_wasm_bg.wasm`, byte-identical to the package's pkg directory).
- pip fetches micropip at run time from the CDN. Nothing is vendored beyond the Pyodide core. Wheels are not added to `web/vendor/` without owner approval.

## Checks

- `npm run check` runs `node --check` on the server, the scripts and the web files.
- `npm run lint:comments` (`scripts/lint-comments.mjs`) lists each comment in repo-owned tracked files with its file and line, and exits non-zero when there are any. Vendored bundles with comments are reported as VENDORED when their upstream is recorded. A tracked file of an unknown type fails.
- `npm run lint:architecture` (`scripts/lint-architecture.mjs`) checks the claims in `ARCHITECTURE.md` and `AGENTS.md` against the code and records the `cc242f5` check. Its live checks start headless Chromium on the local relay.
- `npm run witness` (`scripts/witness.mjs`) drives headless Chromium through `scripts/browser-driver.mjs`, using `CHROME_BIN`, and checks the in-page shell end to end.
- The witness groups are one file each in `scripts/witness/groups/`. The helpers they share are in `scripts/witness/shared.mjs`, and `scripts/witness.mjs` keeps the runner.

## Fresh-tree notes

- A tree from `git archive` has no `.git`. The lints call git, so they cannot run there.
- The `cc242f5` record (the owner commit) reports PASS when the object resolves to a commit. It reports UNVERIFIED (no history) only when the object does not resolve and the tree has one commit. It FAILs when the object does not resolve on a tree with more history.

## Hosted webserver system

`src/webserver-registry.js` owns `.thebird/webservers.json` and `.thebird/webservers/<id>/`. `bin/thebird-webserver.js` provides register/unregister/list/status commands. `src/web-host.js` adds live `/__thebird/*` and `/sites/<id>/*` APIs atop the canonical static host: registry, EventSource HMR, MCP descriptors/proxy and progress feedback. `sdk/node/index.js` and `sdk/browser/index.js` are the shared SDK. `web/webserver-shell.js` renders the responsive shell on the normal `/` page; `web/prompts.json` is the user-wide agent prompt. The contract is `docs/WEBSERVER_STANDARD.md`.


## Lazy Craft apps

GridCraft, WordCraft and PDFCraft are lazy native Node CLI adapters registered as live webservers. Use `node bin/thebird-craft.js ensure`, `sample`, `status`, `intent`, `open`, `descriptor`, and `stop`; MCP endpoints are `/__thebird/mcp/<gridcraft|wordcraft|pdfcraft>`. Sheet/doc/PDF intent selects the app, native processes start only per task, and document cards appear live through `window.THEBIRD_FEATURES`/SSE. See `docs/CRAFT_APPS.md`.

## The fx agent in the page

`window.THEBIRD_FX_CAPABILITIES` and `window.THEBIRD_FX_SYSTEM_PROMPT` (`web/fx-capabilities.js`) tell the agent that it has a normal computer: bash, node, npm, npx, qjs, curl and wget, git, python3, pip, sqlite3, `/workspace` files, the MCP and webserver routes, `fetch`, `EventSource`, `window.THEBIRD_WEBSERVERS`, `window.THEBIRD_CRAFT` and `window.THEBIRD_FEATURES`. `assertNoHostRefusal` rejects a system prompt that says terminal tools are unavailable or that the browser is a crippled JavaScript host. The tools are in `web/fx-host-tools.js` and are wired at page start (`document.body.dataset.fxTools = 'wired'`).


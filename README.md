# thebird

A bash terminal that runs in the browser. Commands run in just-bash, a bash written in JavaScript, with the in-page runtime in `web/engine/` as the Node 20 emulator behind `node`, `qjs`, `npm` and `npx`, inside a Web Worker, over files kept in the browser's OPFS storage. In-page builtins provide `git`, `sqlite3`, `python3`, `pip`, `curl`, `wget` and `fx`, a coding agent that matches gmfx's surface. Apps share floosie's browser stream hub. The only Node code is a static server that serves the page and hosts the registered sites.

The earlier gm-backed CLI and library were removed.

Live: https://anentrypoint.github.io/thebird/ (GitHub Pages, deployed from `main` by `.github/workflows/pages.yml`).

## Requirements

- Node >= 22, for the static server.
- Chromium, for the witness. Set `CHROME_BIN`; the default is `/usr/bin/chromium-browser`.

The engine bundles are committed. To regenerate them after changing `scripts/engine-pin/` (needs network):

```bash
node scripts/vendor-engine-deps.mjs
node scripts/vendor-sqlite.mjs
node scripts/vendor-floosie.mjs
```

The first three run `npm ci --ignore-scripts` on the pinned lockfile in a temporary directory and bundle with esbuild; each accepts `--verify` to check the committed files against `manifest.json`. `vendor-floosie.mjs` builds floosie's bare JS browser bundle from `../floosie`, or `FLOOSIE_REPO`, and the Pages workflow rebuilds it from floosie `main` on every deployment.

## Run

```bash
npm start
node bin/thebird-relay.js --port 8080 --host 127.0.0.1
```

Open the URL the server prints. `--port` defaults to an OS-assigned port and `--host` to `127.0.0.1`. The server answers GET and HEAD for files, and the page's `/__thebird/state`, `/__thebird/registry` and `/__thebird/events` routes.

## Canonical local web host

The canonical serving path is the built site served with cross-origin isolation; **the in-page engine in the browser is the runtime**, not a Node-side application server. Build and start it on a known localhost port:

```bash
node scripts/build-pages.mjs
npm run host
```

Open `http://127.0.0.1:4173/`. `npm run host` sends `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, so OPFS/worker paths, and cancellation work in a normal browser URL. `npm run host:status`, `npm run host:check` and `npm run host:stop` manage that exact host; `npm run host:serve` runs the same host in the foreground. `npm start` remains the source-tree development relay, not the canonical built-site host.

fx and page scripts can program visible cards through `window.THEBIRD_FEATURES` (`web/features.js`), with `register`, `update`, `remove`, `list` and `clear`. `web/features.json` registers a demo card at boot. See `docs/WEB_HOSTS.md` for the API and runbook.

`npm run host:check` verifies HTTP 200, content types, COOP/COEP headers, the terminal title/engine, and headless Chromium DOM showing the fx-programmed feature cards.

## Query parameters

- `?run=<command>` runs each `run` value in order when the page loads. The body gets `data-done="true"` when they finish. Repeat the parameter for more commands.
- `?featureProgram=1` runs the feature demo and adds its visible card to `window.THEBIRD_FEATURES`.

## What works

- Bash syntax and common commands from just-bash: pipelines, variables, loops, functions within a line, redirects, heredocs, sed, awk, grep, find, jq, sha256sum and others. Variables, the working directory and `$?` carry from one line to the next.
- `node <script>`, `node -e`, `node -p` and `node -v` on the in-page runtime, with CommonJS and ES modules over the workspace. A script that starts an `http` server returns while the server stays up; `curl http://localhost:<port>/` reaches it.
- `npm init`, `install`, `uninstall`, `ls`, `run`, `start`, `test` and `view`, and `npx <package>`, against registry.npmjs.org.
- `git init`, `status`, `log`, `diff`, `add`, `commit -m`, and local `branch` and `checkout`. `commit` runs the in-page gate.
- `sqlite3 <database> <sql>` over sql.js, with the database kept as a file in OPFS; `-csv`, `-json`, `-header`, `.tables`, `.schema` and `.dump` work, and SQL can come from a pipe.
- `python3 -c <code>` and `python3 <file>`, run by Pyodide.
- `pip install <package>...` for pure-Python packages from PyPI.
- `curl` and `wget`, for hosts that send CORS headers to the page and for servers running in the page.
- `fx` opens the agent in the terminal; `fx -p <prompt>` runs one turn. It needs `window.THEBIRD_FX = { apiKey, model, baseUrl }, with no default provider` (the settings panel sets it), reads and edits files and runs bash in the workspace, keeps sessions (`fx sessions`, `fx -c`, `fx --resume <id>`), and uses gmfx's tool names (`read_file`, `write_file`, `edit_file`, `glob_files`, `grep_files`, `Bash`, `run_code`), and takes the AI Gateway or a custom `openai-chat-completions` or `anthropic-messages` provider. fx and page scripts can also register visible DOM cards through `window.THEBIRD_FEATURES`.
- `feature '<json>'` applies a visible-feature request through the same API.
- `playwriter --version`, `playwriter status`, `playwriter execute <code>` and `playwriter stdio '<json-rpc>'`. Load the Birdman extension, grant the toolbar button on the thebird tab, then `playwriter execute <code>` controls other tabs over CDP. No Node playwriter server or upstream browser extension is used.
- `which`, `type` and `command -v` give the same answer for each name.

## Limits

- Functions and aliases defined on one line are gone on the next. Output of a command appears when it ends, not as it runs. `ls -l` prints fixed permissions, owner and times and no symlink targets (`ls -F` marks links with `@`). `type` and `command -v` report in-page builtins as `/usr/bin/<name>`.
- The engine is a Node 20 emulator: no native addons, no real child processes, no `node` REPL, and npm lifecycle scripts do not run. `node -e "while(true){}"` is stopped by Ctrl-C only by restarting the shell worker, which loses shell variables.
- No host binaries; they exit 127.
- No git remotes. `push`, `fetch` and `pull` are refused.
- pip takes plain names only. Version specifiers, URLs and packages in the Pyodide set are refused. Installed packages last for the page session.
- Each command line has a 900 s limit. See `ARCHITECTURE.md`.

## Keys

- Up and Down: history.
- Tab: command names on the first word, otherwise workspace paths.
- Ctrl-C: cancels the running command and drops queued lines.
- Touch: tap the terminal to focus it. Drag on it to scroll the output.
- Ctrl-L clears the output. Ctrl-U clears the line. Ctrl-A and Ctrl-E move to the start and end of the line.
- Left, Right, Home, End and Delete edit the line, Ctrl-K cuts to the end and Ctrl-W cuts the word before the cursor. Paste inserts the text. Each pasted line break becomes a space, so pasting does not run the lines; press Enter to submit.

History is kept in localStorage under `thebird.history`. It holds the submitted command lines only, capped at 500.

## Validation

```bash
npm run check
npm run host:check
npm run lint:comments
npm run lint:architecture
npm run witness
```

`npm run witness` drives headless Chromium through `scripts/browser-driver.mjs` and checks the in-page shell end to end. `npm run host:check` drives headless Chromium against the canonical isolated host and checks HTTP status/content types/COOP+COEP, the rendered terminal title and the fx visible-feature DOM.

## Hosted webservers

thebird has a standardized, live hosted-site system. Agents use normal Node, npm and bash commands:

```bash
node bin/thebird-webserver.js register my-app --title 'My App'
cd .thebird/webservers/my-app
npm install
npm start
```

Each registered server gets a normal folder scaffold and live standard routes under `http://127.0.0.1:4173/sites/my-app/`: `/`, `/favicon.ico`, `GET /settings`, `POST /settings` and `GET /mcp`. The canonical host exposes `/__thebird/registry`, `/__thebird/events` (SSE/HMR), `/__thebird/progress` and `/__thebird/mcp/<id>`. The normal `/` page includes a responsive Discord-like shell: collapsible desktop side bar and a fullscreen phone view. `window.THEBIRD_WEBSERVERS` is the browser SDK; `thebird/sdk/node` is the Node SDK. See `docs/WEBSERVER_STANDARD.md`.


## Lazy Craft apps

GridCraft, WordCraft and PDFCraft are lazy native Node CLI adapters registered as live webservers. Use `node bin/thebird-craft.js ensure`, `sample`, `status`, `intent`, `open`, `descriptor`, and `stop`; MCP endpoints are `/__thebird/mcp/<gridcraft|wordcraft|pdfcraft>`. Sheet/doc/PDF intent selects the app, native processes start only per task, and document cards appear live through `window.THEBIRD_FEATURES`/SSE. See `docs/CRAFT_APPS.md`.


## The fx agent in the page

fx is configured with a user-wide capability prompt: bash, node, npm, npx, qjs, curl/wget, git, python3, pip, sqlite3, `/workspace` files, MCP/webserver routes, `fetch`, `EventSource`, `window.THEBIRD_WEBSERVERS`, `window.THEBIRD_CRAFT` and `window.THEBIRD_FEATURES` are available in-session. `web/fx-capabilities.js` supplies the prompt and refusal detector, and `web/fx-host-tools.js` supplies the runtime-wired tools. Agents must not be told that terminal tools are unavailable or that the browser is a crippled JavaScript host.

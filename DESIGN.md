# Design

thebird is a bash terminal that runs in the browser. The page does the work, and Node only serves the files.

## Decisions

- Browser-only execution. Commands run in a Web Worker (`web/shell-worker.js`) over the OPFS tree. No host process runs commands.
- just-bash is the shell (`web/bash-shell.js` over `web/node-engine.js`), a bash written in JavaScript that gives bash semantics without a host. almostnode runs `node`, `qjs`, `npm` and `npx`. Both work over one `WorkspaceFS` that delegates to the OPFS shim, so there is one tree and nothing to synchronise.
- In-page builtins cover the rest: git over isomorphic-git, sqlite3 over sql.js, python3 and pip over Pyodide, curl and wget over `fetch`, and `pi`, a coding agent over pi-agent-core and pi-ai.
- The page has no call path to the host. The static server answers GET and HEAD only and binds 127.0.0.1 by default.
- The engine is JavaScript only: no WebAssembly Node and no Wasmer sandbox. The earlier edge.js runtime and the fx agent were replaced by almostnode and pi.
- No external execution engine. The earlier CLI, library, REPL, verb passthrough and relay POST endpoints are gone, so the page runs every command itself.
- No library API and no CLI. The package exports nothing; the product is the page.
- Browser code uses the modules in `web/shims/` in place of `node:` imports.
- Third-party bundles are committed unmodified. Generated runtimes (almostnode, pi, sqlite) are built from a pinned lockfile and recorded by SHA-256 in a manifest.

## Layers

1. Page: `web/terminal.html`, `web/terminal.js`, `web/pty-adapter.js`, `web/shell-client.js`. xterm.js draws the screen and handles escape sequences; the adapter keeps the input line, history, Tab and the run queue, and passes keys and paste in and output bytes out.
2. Worker: `web/shell-worker.js`. Hydrates OPFS, creates `/workspace`, answers run, complete, cwd and cancel messages, and flushes OPFS after each message.
3. Shell: `web/bash-shell.js` over just-bash, and the engine in `web/node-engine.js`.
4. Builtins: `web/git-in-page.js`, `web/sqlite-in-page.js`, `web/python-in-page.js`, `web/curl-in-page.js`, `web/pi-in-page.js`, and the commit gate `web/commit-gate.js`.
5. Storage and shims: `web/shims/`, with the OPFS-backed filesystem in `web/shims/fs.js`.
6. Static server: `src/relay.js`, started by `bin/thebird-relay.js`.

Details, limits and measurements are in `ARCHITECTURE.md`.

## Rules

- Browser code imports nothing from Node.
- Repo-owned code has no comments.
- A `node:` import in in-page code needs a shim in `web/shims/` first.

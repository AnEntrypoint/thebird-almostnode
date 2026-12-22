# Node, npm and other programs in the page

How `node`, `npm`, `curl`, `sqlite3` and `make` work in the page, and where they differ from the real ones. The reference is Node 24, npm 10, curl 8.5 and GNU Make 4.3 on Linux. The shell around them is in [shell.md](shell.md).

## A run

`node` is a shell command (`web/node-engine.js`). It reads its options (`web/node-args.js`, `NODE_OPTIONS` and `--env-file` included) and starts one program (`runNodeProgram` in `web/node-run.js`) on the shell worker's thread:

- Its modules come from a `Runtime` (`web/engine/runtime.js`), one per program.
- Its timers, listeners, sockets and watchers belong to an activity scope (`web/node-activity.js`). The scope says when the program has nothing left to do, runs each callback as that program, and drops everything when the program ends.
- Its files are the shell's (`web/node-fs*.js` over `web/shims/fs.js`).
- Its standard streams are the command's: input is read as it is needed (`web/process-input.js`), and what a program leaves unread stays for the next command.
- An uncaught error prints the frame, caret, stack and `Node.js v24…` line that Node prints (`web/node-report.js`, `web/engine/stack-frames.js`).

A foreground program whose only remaining work is a server, its own or a child's, returns to the prompt and leaves the server running. The next program that listens on the port takes it over; a port held by a background job is `EADDRINUSE`.

## Modules

`web/engine/module-resolve.js` resolves names as Node does: `exports`, `imports`, conditions, self references, `node_modules` lookup. `module-cjs.js` loads CommonJS with the public `Module` surface, `module-esm.js` loads ES modules with live bindings, cycles, top-level `await` and import attributes, and `module-source.js` rewrites ES module source for both. `require` of an ES module works unless it uses top-level `await`. Packages load from `node_modules` as published; nothing is replaced by a page version. Native addons (`.node`) and `.ts` files cannot run.

`web/engine/builtin-table.js` lists the built-in modules. Each lives in `web/engine/shims/`, except the ones that need the run (`fs`, `child_process`, `module`, `process`, `worker_threads`, `node:test`), which `web/node-run.js` makes.

## Network

`net` joins two sockets in memory, and `http`, `https` and `tls` put real HTTP bytes on them (`http-client.js`, `http-server.js`, `http-parser.js`, `http-messages.js`). So keep-alive, chunking, trailers, `Expect`, `CONNECT`, upgrades and half-closed sockets behave as in Node. `fetch` in a program and `curl` use the same servers.

Anything outside the page goes through the browser's `fetch` or `WebSocket` (`web-gateway.js`), so the other side must allow the page by CORS. There is no raw TCP or UDP: `net.connect` to another host fails with `EHOSTUNREACH`. The page's own origin is never treated as an in-page server, because git and Python load their files from it.

## Child processes

`web/node-child.js` runs a child in a new shell on the same worker. A `node` child is a program of its own, with live streams, signals and, for `fork`, an IPC channel (`web/child-channel.js`). The output of any other child arrives when it ends. A child sees the exported variables and shares the files at once.

`worker_threads` (`web/node-workers.js`) gives each worker its own runtime and scope, but on the same thread: a worker that computes blocks its parent.

### Synchronous commands

`execSync`, `spawnSync` and `execFileSync` (`web/child-sync.js`) must stop the caller, so the command runs in a second worker, the helper:

1. The caller sends the command and the files changed since the last one (`takeChanges` in `web/shims/fs.js`) over a `MessagePort`, then blocks in `Atomics.wait` (`web/sync-helper.js`).
2. The page starts the helper on first use (`web/sync-helpers.js`, `web/sync-worker.js`); it runs the command with the same `child_process` code (`web/sync-server.js`).
3. Output, the result and the files the command changed come back through shared memory (`web/sync-wire.js`).

Limits:

- It needs `SharedArrayBuffer`, so the page must be cross-origin isolated. `sw.js` arranges that after the first load. Without it the call is refused with the asynchronous function to use instead.
- The caller's thread is stopped, so a server that the caller or another job runs on it cannot answer the command. Such a server is reachable from an asynchronous child.
- A server that the command leaves running lives in the helper.
- The helper holds a second copy of the files in memory.
- Ctrl-C and `timeout` reach the command. One that never yields is dropped with its helper after half a second.

## npm

`web/node-npm.js` holds the commands, `web/npm-install.js` and `web/npm-tree.js` the installer, `web/npm-pack.js` the packer. Packages come from the registry, a folder (linked) or a tarball. Install scripts do not run. `npm run`, `npm test` and `npx` use the calling shell's variables with the package's `.bin` folders first in `PATH`. `audit`, `fund` and `dedupe` do nothing. `npm pack` compresses with another gzip, so sizes and hashes differ from npm's.

## Differences kept

- `AsyncLocalStorage` loses its store after an `await` inside `run`, because a page cannot observe the continuation. Timers and callbacks keep it.
- `util.inspect` shows a settled promise as `<pending>`.
- `fs.watch` polls every 100 ms.
- `crypto` signs and verifies with RSA and EC keys only through a callback or promise (WebCrypto).
- There is no `node` prompt, inspector or permission model.

## curl, wget, sqlite3 and make

- `curl` (`web/curl-in-page.js`) and `wget` (`web/wget-in-page.js`) take the options a script uses, with the messages and exit codes of the real ones. A refused option names what to use. An outside host that sends no CORS headers gets a note that says so. `curl` has no progress meter and no FTP.
- `sqlite3` (`web/sqlite-in-page.js`) runs SQLite in WebAssembly with the common dot commands, `.import` included.
- `make` (`web/make-command.js`) follows GNU Make with its functions, conditionals, special targets and messages. `-j` runs serially; archive members and `.SECONDEXPANSION` are missing.

## Checking a change

Write a program, run it under Node 24 and in the page, and compare the output. When they agree, add it:

- `test/fixtures/node-parity.json`: programs and their Node output (`test/node-parity.test.mjs`).
- `test/fixtures/node-cli.json`: shell scripts that call `node` (`test/node-cli.test.mjs`).
- `test/fixtures/network-parity.json`: `curl`, `wget` and HTTP cases.

`test/support/sync-helper.mjs` gives a test the helper for synchronous commands, on `worker_threads`. `test/child-sync.test.mjs` covers limits, input and the refusal.

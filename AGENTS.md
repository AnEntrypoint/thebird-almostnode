# thebird

unkernel's desktop page with our apps, as a static site. [README.md](README.md) says what it does and how to run it.

## Policies

- The machine and the desktop are unkernel's, used as a dependency: do not copy its code here, and do not imitate a program that Debian has. A feature unkernel offers replaces our own version of it (owner, 2026-12-22).
- Maximum black magic, minimum code: when two pieces of code do nearly the same thing, they become one parametrised piece. Prefer a table, a derived value or a generic walker over a repeated block.
- Buildless to iterate, built to distribute: `npm start` runs the source as written, and only CI needs a build.
- `.github/workflows/refresh.yml` takes the newest unkernel, Freefall and Freddie every night, one after the other, and merges and deploys each one when the tests pass with it. To hold one back, take its entry out of the matrix.
- Repo-owned code has no comments (`npm run lint:comments`).
- Plain JavaScript modules, Node 24.20 or later. Conventional Commits.
- Tests run the real thing. `npm test` builds the site and boots it in Chrome.

## Where things are

| Path | What it holds |
| --- | --- |
| `desktop/page.mjs` | Builds or serves unkernel's page, from the pinned commit of unkernel, with our parts in it |
| `src/unkernel.js`, `scripts/unkernel/` | The pinned commit of unkernel. It is built unchanged into unkernel's npm package and base distro and released as `unkernel-<key>`; `npm run unkernel` builds it here |
| `desktop/apps/*.js` | One launcher group each, in the order of `apps` in `page.mjs`. `unkernel-page/<path>` imports a module of unkernel's `web/src` |
| `desktop/service-app.js` | An app that shows the page of a service in the machine |
| `desktop/sdk.js`, `desktop/network/` | The machine as the page starts it, and its network through the page |
| `desktop/disk-room.js`, `desktop/room.js`, `guest/boot/room.sh` | How much of its disk the browser has room for, measured beside the disk, told to Linux |
| `desktop/opencode/`, `guest/opencode/` | The opencode server in a worker of the page, built by `scripts/guest/opencode.mjs` from its own lock file. Its clients are opencode's own terminal interface (`guest/opencode/tui.py` relays it to the page over vsock, with a password that only the page checks) and the page's command line |
| `scripts/opencode-tui/` | That interface alone, compiled ahead of time for arm64. It is too large for the site, so CI releases it as `opencode-tui-<key>`, a zstd patch over files that npm already serves (Bun and OpenTUI's library), and `scripts/guest/opencode-tui.mjs` puts only the patch into the site. The machine puts the program together on the first `opencode`. Its version is the one of `@opencode/sdk` in `desktop/opencode/package.json` |
| `desktop/freefall/`, `guest/freefall/` | The screen that Freefall sees and uses: the Linux windows of the page |
| `scripts/freefall/` | Freefall's search patterns and generated methods, prepared by the site build because that takes seconds in the machine |
| `desktop/seed.js`, `scripts/seed.mjs` | The started machine that a first visit gets from `seed/`, and how the site gets it |
| `guest/<name>/` | Programs for the machine, read-only at `/opt/thebird/<name>/`. An executable `run` starts at boot |
| `guest/agents/`, `guest/mcp/`, `scripts/mcp/` | Coding agents from npm, fetched and unpacked by the page (`desktop/network/npm-package.js`), the one MCP server for all of them, and its entry in the settings of each agent |
| `scripts/guest/<name>.mjs` | Fetches or builds what is not in the repository into `.thebird/guest/<name>/`, which appears in the same folder of the machine. Versions are pinned, with checksums |
| `scripts/linux-image/` | The recipe of the Debian image, with what makes slow programs start faster: `mousepad-menus.c` fills a menu of the text editor when it is first opened, `npm-in-one-file.mjs` makes npm one file whose code is compiled, `ensurepip.py` copies a prepared pip into a new Python environment, and `layer.sh` compiles `<iostream>` for g++. None changes what the program does |
| `src/`, `bin/` | The relay and the lookup of the image |

A service in the machine listens on `127.0.0.1` with a port of its own: 7270 Drive & status, 7272 Freddie.

## Boundaries

- `EDITS` in `desktop/page.mjs` is the one place that changes text of unkernel's page. The build fails when a text is no longer there. Use a hook of unkernel instead when it has one.
- `EDITS` in `scripts/guest/freefall.mjs` is the one place that changes Freefall's code. The build fails when a text is no longer there.
- The site has to work under any base path, from a server that sends no headers: `desktop/isolation-worker.js` is served as `sw.js` and isolates the page. Keep that file name, because browsers hold older workers under it.
- The relay binds `127.0.0.1` and must keep sending `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.
- `/__thebird/wisp` is the owner's decision (2026-11-28): public addresses only by default, loopback, private and local-port access only through the `THEBIRD_WISP_ALLOW_*` variables, and only for a page of the same origin under an address, `localhost` or a name in `THEBIRD_WISP_HOSTS`. Do not loosen it without asking.
- `thebird-relay --pair` (2026-12-27) adds one case: a page of the `--app` origin with the token of that run, which reaches public addresses only, whatever the variables say. The printed link holds a port and the token and no host, so it can name no other computer. Every site under `anentrypoint.github.io` has the same origin as the page and can read its token.
- Any edit in `scripts/linux-image/` except to `release.sh`, and each new pin of unkernel or edit in `scripts/unkernel/`, means a new image, which CI builds and releases in about half an hour.

## Behaviour that must hold

- Files survive a reload, a machine that stopped and an update of the site. The disk of a sandbox is `kwdisk/thebird-<sandbox>-v1` in the browser's storage; a rename loses the files of every visitor.
- No command or request of the machine has a default time limit. Do not add one.
- The page network's key never leaves the browser, and its certificate is trusted only inside the machine.
- A request of the page network is sent again without some headers only when it was not sent at all (a `GET`, or a preflight that refuses their names), and never with the key in the check that decides it.
- The started machine in `seed/` is public. It holds no key, and a program that runs in it takes new random numbers and the new certificate after it is restored (`guest/freddie/restored.cjs`).
- A page that is still open when the site gets a new version keeps working: a program whose file is gone from the site waits, and the page offers a reload. It never gets an I/O error for it.
- When the browser's storage is full, programs get "No space left on device" and deleting files makes room. The disk never answers with an I/O error for it: Linux would then make the disk read-only until a reload, which cannot finish while the storage is full.
- A tab in the background is held only when nothing works in the machine (`guest/boot/rest`).
- The opencode server of the page holds keys and edits files. Over vsock or loopback it answers only a request with the password of an `opencode` that is attached at that moment.
- No key or token is committed.

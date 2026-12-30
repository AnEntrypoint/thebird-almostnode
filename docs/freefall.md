# Freefall

Agents in the page can see and operate the programs of your computer through [Freefall](https://github.com/walidboulanouar/freefall). A web page cannot connect to Freefall itself, so the page has to be served by the local host.

## Start

```bash
npm ci
node scripts/freefall.mjs --private PROGRAM
```

Open the address it prints. On Linux the command installs the pinned Freefall if it is missing, starts Freefall's brain and its Linux client, builds the site if needed and serves it with the desktop on. Ctrl+C stops what it started.

- `--private PROGRAM` names the one program Freefall may see and act on, such as `--private gedit`. It runs in Freefall's background mode: your pointer and keyboard stay yours, and actions work on the numbered elements that `observe` lists (`press #3`, `type #3 "text"`, `focus #3`), not on coordinates. The program needs a window and an accessibility tree. Without `--private` Freefall only looks (dry run): it sees the whole screen and nothing is pressed or typed.
- `--yes` passes Freefall's own `--yes`, which accepts who receives the screen without asking; it is for a run with no terminal to answer in.
- `--port N` sets the port of thebird's address; `FREEFALL_PORT` sets Freefall's.
- `node scripts/freefall.mjs install` only installs.

`npm run freefall -- --private PROGRAM` is the same command.

Stop Freefall at any time by pressing Esc twice or with `freefall-linux stop`. Freefall asks you before it sends, deletes or pays.

## Install

`scripts/freefall-pin.mjs` names the version, the commit and the checksums of the release files. On Linux the script fetches that commit, applies the edits listed in the same file, installs the brain into a virtual environment from Freefall's own lock file (every package checked against its hash) and builds the Linux client with cargo. It all goes into `~/.local/share/thebird-freefall/`, with `freefall` and `freefall-linux` linked from `~/.local/bin`.

It needs git, a C compiler, Rust 1.85 or newer and Python 3.11 or newer with venv (or uv), and it says which are missing. A Wayland session also needs `libpipewire-0.3-dev libclang-dev clang pkg-config`. Background mode needs the accessibility bus (`at-spi2-core`), which desktop sessions have.

The edits are needed because the released Linux client stays connected to the brain only while it runs a task of its own, so `desktop observe` and `act` could never reach it. They add a `--stay` flag to the client and add the numbered elements to `observe` answers. Freefall's official AppImage has neither.

On macOS and Windows the script installs nothing: it prints which file to download and the checksum it must have. On macOS, open the Freefall app before using the desktop. The Windows preview connects only while it runs a task typed into it, so `observe` and `act` cannot use it yet.

## In the page

- the gm agent and Freddie have a `desktop` tool and see the pictures;
- the shell has a `desktop` command for you, opencode and the agents (`desktop` alone lists it). `observe` and `act` print the numbered elements and save the picture to `/workspace/.gm/desktop.jpg`, which opencode can read.

With Freefall already running you can serve the page alone with `node bin/thebird-web-host.js start --desktop`. Freefall's planning model and keys come from the host's environment (`GM_API_KEY`, `GM_DESKTOP_MODEL`), not from the page's settings; `GM_DESKTOP_MODEL=auto` starts the brain without a planner, and `FREEFALL_PROVIDER=fake:demo` gives its offline demo, which `run_task` can use in dry run only.

Without `--desktop`, and on the public site, there is no desktop tool. With it, the host answers only its own page on this computer (loopback address, same origin, JSON requests). Everything served from that origin counts as the page, including a local server you open through `__thebird/port/<n>/`.

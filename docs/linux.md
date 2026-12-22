# The Linux machine of the page

The page runs a real Linux: Debian on arm64, booted in the browser by [unkernel](https://github.com/pithings/unkernel). thebird uses it as an npm package at an exact version and holds none of its code, so a new release arrives as a version bump. The page keeps no shell, Node, Python or git of its own, and there is no fallback: a browser without WebAssembly JSPI (before Chrome and Edge 137, Firefox 153, Safari 27) shows the reason instead of a terminal.

## Parts

| Part | File |
| --- | --- |
| Boot, the disk, terminals, the commands `gm` and `playwriter` that a guest program calls in the page | `web/machine-worker.js` |
| The page's side: which tab runs the machine, joining it, restart | `web/linux-machine.js` |
| A terminal tab (xterm.js) on a pty of the machine | `web/linux-pty.js` |
| Settings | `web/linux-settings.js` |
| The agents: file operations, Bash calls, `run_code`, listening ports, changed files | `web/linux/agents.js` in the page, `web/linux/guest/agent.mjs` in the machine |
| Set-up at every boot, and the prompt marks | `web/linux/guest/boot.sh`, `web/linux/guest/bashrc.sh` |
| Network without a relay | `web/linux/gateway.js`, `tls-server.js`, `x509.js`, `http-exchange.js`, `page-fetch.js` |
| Requests to a server in the machine | `web/linux/guest-fetch.js`, `web/port-bridge.js`, `web/thebird-sw-routes.js` |
| The image | `scripts/linux-image/`, `src/linux-image.js` |

`web/linux/guest/` is the one folder of `web/` that runs under Node: the machine reads it, and gm-lib, through the read-only mount `/run/thebird`, which fetches the site's own files (`web/linux/site-fs.js`). A change there needs a page reload, not a new image. Its requests carry the header `x-guest`, for which the relay leaves package specifiers as they are.

## Files

`/data` is unkernel's data disk in OPFS (`kwdisk/thebird-<sandbox>-v1`, 64 GiB at most, sparse), and `/workspace` is its folder `workspace`. The rest of the system is the image plus changes in memory: a package installed with `apt-get` is gone after a reload, a package in `/workspace` stays. `~` is `/workspace` for the agents and `/home/user` for a terminal.

A workspace from before the machine (the OPFS folder `thebird-workspace`) is copied in once at the first boot without replacing a file, then marked `moved-to-linux`. The old folder is kept.

## One machine for each sandbox

The tab that holds the Web Lock `thebird-machine:<sandbox>` runs the machine; the others reach it through the service worker (`joinMachine`). When that tab closes, or the kernel stops, a tab starts the machine again and every terminal opens a new shell. Files stay, running programs do not. When another program holds the disk, the machine starts with a disk in memory and the terminal says so.

## Agents

`agent.mjs` runs gm-lib's Node host on `/workspace` as `user` and speaks JSON lines over its standard input and output. A second process serves `run_code`, so a body that blocks or ends the process does not take the file tools with it. An agent that ended is started again by the next call.

Each Bash call is a fresh `bash -c`. Cancelling one stops its process group. A server started with `&` and its output in a file stays; `ss` lists it, the page announces it as `port:<n>` and shows it at `__thebird/port/<n>/`.

## Network

1. `wisp` in the settings names a Wisp server: the machine has full TCP and UDP through it.
2. Served by the relay, the page uses the relay's `/__thebird/wisp`, which reaches public addresses only (see AGENTS.md).
3. Otherwise, as on the Pages site, each HTTP and HTTPS request of the machine becomes a `fetch` of the page. The page ends TLS with a certificate authority it makes for this browser: the key stays in OPFS, and only this machine trusts it. Sites that do not allow other origins (CORS) answer 502 with that reason, and other ports are refused. npm, PyPI, the Debian mirrors and raw files on GitHub work.

## Settings

`localStorage['thebird.linux']` holds `wisp`, `memory` (MiB, at most 4096), `image` and `relay`; the settings panel shows the first two. A change applies at the next start of the machine.

## The image

`scripts/linux-image/build.mjs` boots unkernel's own Debian in Node, installs `packages.txt` and Node into it, and packs the result with unkernel's tools from the tag of the installed version. Debian packages come from the snapshot that version pins, so the same inputs give the same package versions. `packages.list` and `image.json` lie beside the image, and each package keeps its licence in `/usr/share/doc`.

The key of an image is the hash of the unkernel version and of the recipe. The image is looked up in this order: `.thebird/linux/<key>/`, the release `linux-image-<key>` of this repository, unkernel's stock Debian (relay only; it has fewer programs, and `node` downloads itself on first use). The `pages` workflow builds and releases a missing image before it builds the site.

```bash
npm run image
```

## Updates

The `refresh-unkernel` workflow installs the newest `unkernel` and `wland` each day. When there is one it builds and releases the image, runs the tests on it and opens a pull request that changes only `package.json` and `package-lock.json`.

## Tests

`test/linux-machine.test.mjs` boots the image in Node with the page's own modules: the copied workspace, file tools, shell calls and cancelling, `run_code`, a server with cookies, and the page network. It is skipped where the image is neither built nor released. The parts without a machine have their own tests (`test/linux-*.test.mjs`, `test/port-preview.test.mjs`).

## Licences

The unkernel package is MIT and, for the kernel, GPL-2.0-only. The built site carries the notices of every package it ships in `licenses/`, and `linux/image.json` names the tag that holds the source.

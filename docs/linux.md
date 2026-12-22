# The Linux machine of the page

The page runs a real Linux: Debian on arm64, booted in the browser by [unkernel](https://github.com/pithings/unkernel). thebird uses it as an npm package at an exact version and holds none of its code, so a new release arrives as a version bump. The page keeps no shell, Node, Python or git of its own, and there is no fallback: a browser without WebAssembly JSPI (before Chrome and Edge 137, Firefox 153, Safari 27) shows the reason instead of a terminal.

## Parts

| Part | File |
| --- | --- |
| Boot and the network choice, shared with the Node test | `web/linux/boot.js` |
| The tab that runs the machine: disk, terminals, sound, camera, GPU, the commands `gm`, `playwriter` and `open` that a program calls in the page | `web/machine-host.js` |
| Every tab: which one runs the machine, joining it, restart | `web/linux-machine.js` |
| A terminal tab (xterm.js) on a pty of the machine | `web/linux-pty.js` |
| Settings | `web/linux-settings.js` |
| Programs of the page in the machine, and the messages with them | `web/linux/guest-program.js`, `web/linux/frame-port.js` |
| The agents: file operations, Bash calls, `run_code`, listening ports, changed files | `web/linux/agents.js` in the page, `web/linux/guest/agent.mjs` in the machine |
| Set-up at every boot, and the prompt marks | `web/linux/guest/boot.sh`, `web/linux/guest/bashrc.sh` |
| Network without a relay | `web/linux/page-fetch.js` in the page, `web/linux/guest/network.mjs` in the machine |
| Requests to a server in the machine | `web/linux/guest-fetch.js`, `web/port-bridge.js`, `web/thebird-sw-routes.js` |
| Windows | `web/linux/screen.js`, `web/linux-windows.js`, `web/linux/guest/desktop.sh` |
| Devices and folders of the computer | `web/linux-devices.js`, `web/linux/devices.js`, `web/linux/folder-fs.js` |
| The image | `scripts/linux-image/`, `src/linux-image.js` |

`web/linux/guest/` is the one folder of `web/` that runs under Node: the machine reads it, and gm-lib, through the read-only mount `/run/thebird`, which fetches the site's own files (`web/linux/site-fs.js`). A change there needs a page reload, not a new image. Its requests carry the header `x-guest`, for which the relay leaves package specifiers as they are.

## Files

The whole system stays. unkernel's data disk in OPFS (`kwdisk/thebird-<sandbox>-v1`, 64 GiB at most, sparse) holds every change to the image, so a package from `apt-get install`, a file in `~` (`/home/user`) and `/workspace` survive a reload and a new image. Only `/tmp` and `/run` are in memory. `/workspace` is the folder `/data/workspace` of that disk. `sudo kw-overlay discard` and a reload go back to the plain image and keep `/data`.

A workspace from before the machine (the OPFS folder `thebird-workspace`) is copied in once at the first boot without replacing a file, then marked `moved-to-linux`. The old folder is kept.

## One machine for each sandbox

The tab that holds the Web Lock `thebird-machine:<sandbox>` runs the machine; the others reach it through the service worker. When that tab closes, or the kernel stops, a tab starts the machine again and every terminal opens a new shell. Files stay, running programs do not. When another program holds the disk, the machine starts with a disk in memory and the terminal says so.

The machine gets half of the computer's processors, at most four. More than one needs a cross-origin isolated page, which the service worker provides.

## Agents

`agent.mjs` runs gm-lib's Node host on `/workspace` as `user`. It speaks the protocol of `web/rpc.js` over its standard input and output, in frames with a size in front. A second process serves `run_code`, so a body that blocks or ends the process does not take the file tools with it. An agent that ended is started again by the next call.

Each Bash call is a fresh `bash -c`. Cancelling one stops its process group. A server started with `&` and its output in a file stays; `ss` lists it, the page announces it as `port:<n>` and shows it at `__thebird/port/<n>/`.

## Network

1. `wisp` in the settings names a Wisp server: the machine has full TCP and UDP through it.
2. Served by the relay, the page uses the relay's `/__thebird/wisp`, which reaches public addresses only (see AGENTS.md).
3. Otherwise, as on the Pages site, each HTTP and HTTPS request of the machine becomes a `fetch` of the page. `network.mjs` answers every name with its own address in a network namespace of its own, and ends TLS with certificates from an authority that the machine makes for itself: the key is in `/var/lib/thebird`, and nothing outside this machine trusts it. Sites that do not allow other origins (CORS) answer 502 with that reason, and other ports are refused. npm, PyPI, the Debian mirrors and raw files on GitHub work.

With `tailnet` in the settings the machine joins a [Tailscale](https://tailscale.com) network under that name; the page asks to open the login page. The tailnet stands beside 1 or 2. On the Pages site, name an exit node, which then carries all other traffic. The identity of the machine is kept in `localStorage['thebird.tailscale.<sandbox>']`.

## Windows

A program with a window (Wayland or X11) opens it in the `windows` tile of the page through unkernel's [wland](https://www.npmjs.com/package/wland), and the tile shows itself for the first window. `desktop`, or the button in the empty tile, starts the real XFCE there. OpenGL runs on the page's WebGL2, Vulkan on WebGPU, video decoding on WebCodecs. The clipboard is shared.

A file dropped on a window goes to its program if it takes files. Any other file dropped on the page is saved in `/workspace/Downloads`, and a terminal gets its path typed. One tab at a time shows the windows. Another tab asks before it takes them, because the programs in them close: the compositor runs in the page that shows them. `?embed=panel:windows` is a page with nothing but them.

## Devices

Sound plays in the page, and the microphone and the camera ask for permission when a program first uses them. The settings panel gives the machine more of the computer, where the browser can:

| Button | In the machine |
| --- | --- |
| Folder | `/mnt/<name>`, read and write; no links and no execute bits, and again after a reload |
| Serial port | `/dev/ttyACM0` and up |
| USB device | a USB port of the machine, for `lsusb`, `adb` and other libusb programs |
| Bluetooth | `hci0` for BlueZ, low energy only, in the tab that runs the machine |

A serial or USB device that was allowed once is connected again by itself.

`open`, `xdg-open` and `$BROWSER` ask before they open an address in a new browser tab. An address on `localhost` opens the server in the machine.

## Settings

`localStorage['thebird.linux']` holds `wisp`, `tailnet`, `exitNode`, `memory` (MiB, at most 4096) and `cpus`, which the settings panel shows, and `image`, `relay` and `tailnetServer` (a headscale server), which it does not. A change applies at the next start of the machine.

## The image

`scripts/linux-image/build.mjs` boots unkernel's own Debian in Node, installs `packages.txt` and Node into it, and packs the result with unkernel's tools from the tag of the installed version. Debian packages come from the snapshot that version pins, so the same inputs give the same package versions. `packages.list` and `image.json` lie beside the image, and each package keeps its licence in `/usr/share/doc`.

The key of an image is the hash of the unkernel version and of the recipe. The relay looks for the image in `.thebird/linux/<key>/` and then downloads it from the release `linux-image-<key>` of this repository. The `pages` workflow builds and releases a missing image before it builds the site. To build it yourself:

```bash
npm run image
```

## Updates

The `refresh-unkernel` workflow installs the newest `unkernel` and `wland` each day. When there is one it builds and releases the image, runs the tests on it and opens a pull request that changes only `package.json` and `package-lock.json`.

## Tests

`test/linux-machine.test.mjs` boots the image in Node with the page's own modules: the copied workspace, file tools, shell calls and cancelling, `run_code`, a server with cookies, and the page network. It is skipped where the image is neither built nor released. The parts without a machine have their own tests (`test/linux-*.test.mjs`, `test/port-preview.test.mjs`).

## Licences

The unkernel package is MIT and, for the kernel, GPL-2.0-only. The built site carries the notices of every package it ships in `licenses/`, and `linux/image.json` names the tag that holds the source.

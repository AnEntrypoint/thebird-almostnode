# thebird

A Linux desktop in the browser. Debian runs in the page itself, on [unkernel](https://github.com/pithings/unkernel), with unkernel's desktop, terminal and launcher around it. There is no server behind it: the files are in the browser, and the machine runs as long as the tab is open.

What thebird adds to that desktop, as apps in the launcher and programs in the machine:

- **Freddie**, an agent that works in the machine, on your files and with your programs.
- **Drive & status**, which keeps the files on Google Drive and says at a glance what is saved, whether there is internet and how much room is left: see [docs/google-drive.md](docs/google-drive.md).
- **The craft apps**: documents, spreadsheets, presentations, PDF, photos, drawings, video and sound. `open report.docx` in a terminal opens the file in its app, and an agent edits it with `wordcraft-cli`.
- **Freefall and agent-browser**, with which an agent sees and uses windows and web pages: see [below](#let-an-agent-use-the-desktop).
- **Sandboxes**: separate machines in one browser, each with its own files. `?sandbox=<name>` opens one, and the Sandboxes app lists and deletes them.
- **A network for a page without a server**: see [below](#network).

Open it at <https://anentrypoint.github.io/thebird-almostnode/>. It needs a browser with WebAssembly JSPI: Chrome or Edge 137, Firefox 153, Safari 27, or later. It is tested in Chrome 158, also with the simulated screen, touch and memory of a phone and a tablet, and in Firefox 153 and 162. It is not tested in Safari itself, only in WebKitGTK 2.54, which has the same engine.

## Run it yourself

With Node 24.20 or later:

```bash
npm ci
npm start
```

That serves the page from its source at <http://127.0.0.1:4173/> (`PORT` changes the port) and reloads it when a file changes. The first start fetches unkernel (its package and its page), the Linux image and Freddie into `.thebird/`.

| Command | What it does |
| --- | --- |
| `npm run craft` | fetches the newest craft apps, which the page then offers |
| `npm run build` | writes the site to `_site`; `-- --base /thebird/` for a site below a path |
| `npm run seed` | starts the machine of the built site once and adds it to `_site/seed`; with the same `--base` as the build |
| `npm run serve` | serves `_site` with the network relay; `-- --host`, `--port`, `--site`, and `--pair` with `--app` |
| `npm test` | builds the site, boots it in Chrome and tests it |
| `npm run image` | builds the Linux image, in about half an hour |
| `npm run unkernel` | builds the pinned unkernel; only needed when it is not released |

### Build unkernel

CI builds the commit of unkernel that `src/unkernel.js` pins and releases it here; `npm start`, `npm run build` and `npm test` download that release, and stop at once when there is none. To build it yourself, run `npm run unkernel` on Linux. It needs:

- Node 24.20 or later
- clang, lld and the LLVM tools, version 22. On Ubuntu these are `clang-22`, `lld-22` and `llvm-22` from <https://apt.llvm.org>, with `/usr/lib/llvm-22/bin` on `PATH`
- `cmake ninja gcc make flex bison bc m4 meson pkg-config python3 perl patch git curl tar gzip bzip2 xz zstd` and e2fsprogs
- rustup, for the `wasm32-unknown-unknown` target

It downloads the rest, among it Zig, Emscripten and the sources of LLVM, Linux and Debian, into `.thebird/`.

## Start

- The first visit gets a machine that is already started, with Freddie running, from the `seed/` folder of the site. It is about 50 MB for each number of processors. A phone, a device with fewer than four threads, or a site without that folder, boots the machine instead.
- A tab that is in the background saves the machine as soon as nothing works in it, and the next visit goes on from there, with the same windows and programs. As long as an agent, a download or a program works, the machine keeps running. A phone stops a tab in the background, so there the machine is saved at once and goes on when the tab is back.
- A tab that is closed while the machine works loses the running programs, not the files.

## Network

The machine takes the first of these that is there:

1. The Wisp relay or the Tailscale network named in the settings.
2. A relay on your computer that you have [paired](#a-relay-on-your-computer) with the page, or the relay of the server that serves the page: `npm start` and `npm run serve` have one. Both reach public addresses only.
3. The page. Each HTTP and HTTPS request of the machine becomes a `fetch` of the page, so it reaches the sites that let other origins read them, such as npm, PyPI, GitHub's API, Google's, and the APIs of Anthropic, OpenAI and OpenRouter. Any other site answers 502 with that reason. When a site refuses only some headers of a request, such as those with which an agent names its session, the request goes without them.

On the network of the page, `npm install` and `pip install` work (`uv pip install` does the same in a few seconds), and `conda install -y <name>` gets programs from conda-forge. `apt` needs a relay, because Debian's servers refuse other sites.

On the network of the page, git reaches GitHub through its API (`guest/git-github`), and keeps an object only when it has the hash that git expects:

- `git clone` of a public repository gets the newest commit of the default branch, or of the branch or tag after `--branch`, without older history. It takes three of the 60 requests that GitHub allows an address in an hour.
- `git fetch origin <branch or tag>` gets another one. `git pull` gets the new commits, for one request each.
- A token for github.com in git's credential helper raises the limit and opens private repositories.
- A push needs a relay.

### A relay on your computer

Some sites let no web page read them: among them the models of opencode Zen and Go, signing in with a Claude or ChatGPT account, and Debian's servers. A relay that you run reaches them, for the page at <https://anentrypoint.github.io/thebird-almostnode/> too. With Node 24 or later:

```bash
npx --yes github:AnEntrypoint/thebird-almostnode --pair
```

Open the link that it prints in Chrome, Edge or Firefox, and allow the page to reach your device when the browser asks. A machine that was already started uses the relay after a restart. The page keeps the link and takes it out of the address. The relay lets in that page's origin with the token of this run only, reaches public addresses only, and sees where the machine connects, not what it sends over HTTPS. Stop it with Ctrl+C. Each start prints a new link, and `#relay=off` at the end of the page's address forgets it. Safari does not let a page of the internet reach your computer: there, run thebird from your computer with `npm run build` and `npm run serve`.

## Let an agent use the desktop

In the machine, an agent works in the Linux windows through [Freefall](https://github.com/walidboulanouar/freefall): it sees a picture of them, clicks, types and drags, or hands a whole task to a planning model. Freddie and gm have it as the tool `desktop`, any other agent as `gm desktop` with a skill, and a web page is the tool `browser` or the program `agent-browser`.

- The arrow in the top bar shows what the agent does and has a Stop button. Pressing Esc twice stops it too.
- Freefall asks on the page before it sends, deletes or pays, before a click that throws unsaved work away, before keys that quit or close, and before an agent's own drag or its click on a spot where it can name no control. No answer counts as no.
- The model, the safety checker and how far the agent may go are in Freddie's settings, under Computer use.
- `open-app <id>` in a terminal opens an app of the launcher; without an ID it lists them.

Claude Code, Codex and Copilot come from npm when `claude`, `codex` or `copilot` is first used, also on the network of the page. On that network, Claude Code works with an API key (`ANTHROPIC_API_KEY`), and signing in with a Claude account needs a relay, because the page may not read the site it signs in at.

`opencode` is opencode's own full-screen interface. Its server is not emulated: it runs in a worker of the page, on the browser's own JavaScript engine, and its commands and files are those of the machine. The interface is compiled ahead of time for the machine and put together on the first run, which downloads about 95 MB, most of it Bun from npm. `opencode run "..."` answers one prompt, `opencode chat` is a line-by-line chat, and sessions stay when the page is reloaded. With a key of your own in the terminal's environment, or saved with `opencode auth login`, it reaches the providers that allow web pages, among them OpenRouter, Anthropic, OpenAI and Synthetic; its own Zen and Go models need a relay on your computer. `opencode upstream` runs all of the program from npm in the machine, much slower.

These, Gemini, Cursor, fx and every other agent that [add-mcp](https://github.com/neondatabase/add-mcp) knows find the MCP server `desktop`. It has one tool each for the windows, a browser and the craft apps, and starts a program only when an agent uses it. `guest/mcp/servers.json` is its table. An agent that is not found gets the command `desktop-mcp`, and one that you take the entry from stays without it.

An agent on your computer uses the whole page with [agent-browser](https://github.com/vercel-labs/agent-browser):

```bash
npm i -g agent-browser && agent-browser install
agent-browser --headed --profile ~/.thebird-browser open https://anentrypoint.github.io/thebird-almostnode/
agent-browser snapshot -i
agent-browser eval "KW.vm.exec('bash', ['-lc', 'ls /workspace']).then((r) => r.stdout)"
```

`--profile` keeps the files of the machine for the next time. `keyboard type` and `press Enter` type into the terminal, `get text .wterm` reads it, and `press Control+Shift+O` opens the launcher.

## Files

The whole system is kept, not only `/workspace`: a package from `apt install` is still there after a reload and after an update of the site. It is on a disk in the storage of the browser, one for each sandbox. When that storage is full, programs in the machine say that the disk is full; delete files in the machine, or make room on the device.

Licences: the site carries those of its parts in `licenses.md`, and each Debian package has its own in `/usr/share/doc`.

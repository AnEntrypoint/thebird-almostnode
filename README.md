# thebird

A Linux desktop in the browser. Debian runs in the page itself, on [unkernel](https://github.com/pithings/unkernel), with unkernel's desktop, terminal and launcher around it. There is no server behind it: the files are in the browser, and the machine runs as long as the tab is open.

What thebird adds to that desktop, as apps in the launcher and programs in the machine:

- **Freddie**, an agent that works in the machine, on your files and with your programs.
- **Drive & status**, which keeps the files on Google Drive and says at a glance what is saved, whether there is internet and how much room is left: see [docs/google-drive.md](docs/google-drive.md).
- **The craft apps**: documents, spreadsheets, presentations, PDF, photos, drawings, video and sound. `open report.docx` in a terminal opens the file in its app, and an agent edits it with `wordcraft-cli`.
- **agent-desktop and agent-browser**, with which an agent sees and uses windows and web pages: see [below](#let-an-agent-use-the-desktop).
- **Sandboxes**: separate machines in one browser, each with its own files. `?sandbox=<name>` opens one, and the Sandboxes app lists and deletes them.
- **A network for a page without a server**: see [below](#network).

Open it at <https://anentrypoint.github.io/thebird-almostnode/>. It needs a browser with WebAssembly JSPI: Chrome or Edge 137, Firefox 153, Safari 27, or later.

## Run it yourself

With Node 24 or later:

```bash
npm ci
npm start
```

That serves the page from its source at <http://127.0.0.1:4173/> (`PORT` changes the port) and reloads it when a file changes. The first start fetches unkernel's page, the Linux image and Freddie into `.thebird/`.

| Command | What it does |
| --- | --- |
| `npm run craft` | fetches the newest craft apps, which the page then offers |
| `npm run build` | writes the site to `_site`; `-- --base /thebird/` for a site below a path |
| `npm run seed` | starts the machine of the built site once and adds it to `_site/seed`; with the same `--base` as the build |
| `npm run serve` | serves `_site` with the network relay; `-- --host`, `--port` and `--site` |
| `npm test` | builds the site, boots it in Chrome and tests it |
| `npm run image` | builds the Linux image, in about half an hour |

## Start

- The first visit gets a machine that is already started, with Freddie running, from the `seed/` folder of the site. It is about 50 MB for each number of processors. A device with fewer than four threads, or a site without that folder, boots the machine instead.
- A tab that is in the background saves the machine as soon as nothing works in it, and the next visit goes on from there, with the same windows and programs. As long as an agent, a download or a program works, the machine keeps running.
- A tab that is closed while the machine works loses the running programs, not the files.

## Network

The machine takes the first of these that is there:

1. The Wisp relay or the Tailscale network named in the settings.
2. The relay of the server that serves the page: `npm start` and `npm run serve` have one, which reaches public addresses only.
3. The page. Each HTTP and HTTPS request of the machine becomes a `fetch` of the page, so it reaches the sites that let other origins read them, such as npm, PyPI, GitHub's API and Google's. Any other site answers 502 with that reason.

On the network of the page, git reaches GitHub through its API (`guest/git-github`), and keeps an object only when it has the hash that git expects:

- `git clone` of a public repository gets the newest commit of the default branch, or of the branch or tag after `--branch`, without older history. It takes three of the 60 requests that GitHub allows an address in an hour.
- `git fetch origin <branch or tag>` gets another one. `git pull` gets the new commits, for one request each.
- A token for github.com in git's credential helper raises the limit and opens private repositories.
- A push needs a relay.

## Let an agent use the desktop

In the machine, Freddie has the tools `desktop` and `browser`, and any other agent finds the programs `agent-desktop` and `agent-browser` and a skill for each. `open-app <id>` in a terminal opens an app of the launcher; without an ID it lists them.

An agent on your computer uses the whole page with [agent-browser](https://github.com/vercel-labs/agent-browser):

```bash
npm i -g agent-browser && agent-browser install
agent-browser --headed --profile ~/.thebird-browser open https://anentrypoint.github.io/thebird-almostnode/
agent-browser snapshot -i
agent-browser eval "KW.vm.exec('bash', ['-lc', 'ls /workspace']).then((r) => r.stdout)"
```

`--profile` keeps the files of the machine for the next time. `keyboard type` and `press Enter` type into the terminal, `get text .wterm` reads it, and `press Control+Shift+O` opens the launcher.

## Files

The whole system is kept, not only `/workspace`: a package from `apt install` is still there after a reload and after an update of the site. It is on a disk in the storage of the browser, one for each sandbox.

Licences: the site carries those of its parts in `licenses.md`, and each Debian package has its own in `/usr/share/doc`.

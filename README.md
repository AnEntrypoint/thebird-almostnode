# thebird

A Linux desktop in the browser. Debian runs in the page itself, on [unkernel](https://github.com/pithings/unkernel), with unkernel's desktop, terminal and launcher around it. There is no server behind it: the files are in the browser, and closing the tab stops the machine.

What thebird adds to that desktop, as apps in the launcher and programs in the machine:

- **Freddie**, an agent that works in the machine, on your files and with your programs.
- **Drive & status**, which keeps the files on Google Drive and says at a glance what is saved, whether there is internet and how much room is left.
- **The craft apps**: documents, spreadsheets, presentations, PDF, photos, drawings, video and sound. `open report.docx` in a terminal opens the file in its app.
- **agent-desktop**, with which an agent sees and uses the windows of the machine.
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
| `npm run serve` | serves `_site` with the network relay; `-- --host`, `--port` and `--site` |
| `npm test` | builds the site, boots it in Chrome and tests it |
| `npm run image` | builds the Linux image, in about half an hour |

## Network

The machine takes the first of these that is there:

1. The Wisp relay or the Tailscale network named in the settings.
2. The relay of the server that serves the page: `npm start` and `npm run serve` have one, which reaches public addresses only.
3. The page. Each HTTP and HTTPS request of the machine becomes a `fetch` of the page, so it reaches the sites that let other origins read them, such as npm, PyPI, GitHub's API and Google's. Any other site answers 502 with that reason.

## Files

The whole system is kept, not only `/workspace`: a package from `apt install` is still there after a reload and after an update of the site. It is on a disk in the storage of the browser, one for each sandbox.

Licences: the site carries those of its parts in `licenses.md`, and each Debian package has its own in `/usr/share/doc`.

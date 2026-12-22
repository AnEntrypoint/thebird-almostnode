# Vendoring

Packages come from npm at the versions in `package-lock.json`: `unkernel`, `wland`, `@xterm/*` and `gm-lib`. The relay serves them unbuilt from `node_modules`; `scripts/build-pages.mjs` bundles them for Pages. Three bundles are committed under `web/vendor/`, because their source is another checkout or a build of its own. Do not edit them.

| Folder | Command | Source |
| --- | --- | --- |
| `birdman/` | `npm run vendor:birdman` (`--verify` checks the hash) | `client/birdman.js` of a Birdman checkout (`BIRDMAN_REPO`, default `../birdman`) at its HEAD, byte for byte |
| `freddie/` | `npm run vendor:freddie` | `web/freddie/` bundled with a Freddie checkout (`FREDDIE_REPO`, default `../freddie`); `npm run vendor:freddie-fresh` fails when Freddie main is ahead, and the `refresh-freddie` workflow opens the pull request |
| `ffmpeg/` | `node scripts/vendor-ffmpeg.mjs` | see the script |

Each folder has a `manifest.json` with the source, the commit and the hashes. `web/vendor/brotli/` is the decoder the service worker loads before it can unpack the site package.

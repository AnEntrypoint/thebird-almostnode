# Feature 12: craft loader and Pages mirror, witness

Run on the final tree of this change. The mirror ran against the real latest release of each of the 13 apps (CI script, locally). The browser was the project's open-source Chromium over the DevTools protocol. Each step is a click on the page.

| Step | Result |
|---|---|
| `scripts/mirror-craft.mjs` on the Pages build | 13 apps mirrored, exit 0; largest stored file 54 MB; index.json lists 13 |
| Download of wordcraft-web-0.21.0.zip | 44 MB; the Pages host returns no Access-Control-Allow-Origin header, so the copy is served from the same origin |
| Load wordcraft on an empty cache | 26 files downloaded and each sha256 verified; activated 0.21.0; the app renders its canvas from craft-live/ |
| Load again, same release | cache-hit, no download |
| Newer release 0.21.1 (simulated, see below) | downloaded and verified; switch offered; 0.21.0 keeps running |
| Switch | active 0.21.1; 0.21.0 removed from the cache; the cache holds only 0.21.1 |
| Newer release 0.21.2 with a corrupt wasm (simulated) | failed (Brotli decompress failed); the running 0.21.1 is unchanged and still renders |
| Node host page, 13 apps listed | 13 rows |
| Load and open pdfcraft 0.23.2 | 40 files verified; PdfCraft renders |
| Load and open photocraft 0.24.6 (wasm in two gzip parts) | 16 files verified; PhotoCraft renders |
| Agent tool thebird_craft status | the steps of the last loads, including failed |
| Agent tool thebird_craft native-tools wordcraft (Node host) | 19 tools from wordcraft-cli mcp |
| Native tools route, curl | wordcraft tools; list_commands call returns format.bold; cadcraft tools; unknown app 503 |

Simulated releases: 0.21.1 and 0.21.2 are copies of the 0.21.0 build with only the version string changed, and 0.21.2 has a flipped byte in its wasm. They exist only in the test site; the real latest release (0.21.0 for wordcraft) was untouched.

Live site (https://anentrypoint.github.io/thebird-almostnode/, deploy of b20d3d6): the workflow mirror step ran in CI (13 apps), craft/index.json is served, and a fresh browser profile loaded gridcraft 0.20.0 (13 files verified, brotli wasm decoded) and rendered GridCraft from craft-live/.

The first Pages run (f8345ea) failed after the mirror: the package verify counted craft/ files that the package skips. Fixed in b20d3d6 by sharing one filter.

Bundle load failure: inside the esbuild bundle the brotli decoder's default wasm URL resolved next to the bundle and returned 404. The loader now passes the wasm URL explicitly. Repeat failures on the test site came after that fix, with a rebuilt site and an older service-worker package held by the browser; a fresh profile on the live site passes. Not isolated further.

Not witnessed: a real newer release published by an app (the switch was witnessed on a simulated one).
## Switch path with the real mirror script under a higher version (2026-12-13)

`scripts/mirror-craft.mjs --as-version 0.20.1` mirrors a release's real files under another version, as the site would look after an app publishes a newer release (the previous version's files leave the site, as in CI). Run on a built site with gridcraft 0.20.0, fresh browser profile, one browser:

| Step | Result |
|---|---|
| Load, open | 0.20.0 active, renders GridCraft |
| Mirror as 0.20.1, reload, load | switch offered: row "0.20.0 · 0.20.1 ready"; cache holds both versions |
| Open while the offer is pending | the running build is 0.20.0, served from the cache although the site no longer has its files |
| Click switch | row "0.20.1"; old version removed from the cache (only 0.20.1 left) |
| Open | craft-live/gridcraft/0.20.1/index.html renders GridCraft |
| Reload and load | cache-hit, no download |

The files of 0.20.1 are the real 0.20.0 files, so this proves the path, not a build that differs.

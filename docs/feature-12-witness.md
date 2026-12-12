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

Not witnessed: the workflow run on GitHub Actions (the mirror ran locally), and a real newer release published by its app.

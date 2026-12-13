# Cold load measurements (2026-12-13)

Headless Chromium, fresh profile for every run, host load average 6 to 10 (noisy). "done" is the page signalling its terminal is ready.

## Sizes on the deployed site (gzip on the wire)

| File | gzip | raw |
|---|---|---|
| web/terminal.bundle.js | 230 KB | 758 KB |
| web/shell-worker.js | 543 KB | 1816 KB |
| brotli decoder wasm | 98 KB | 208 KB |
| thebird-package.tar.br (background, later visits) | 1436 KB | 1441 KB |

A cold first visit transfers 230 KB over the wire in the page's own requests plus the worker, about 0.9 MB in all; the 1.4 MB package is a separate download for later visits.

## Deployed site, three cold loads each

| Build | done (ms) | shell ready (ms) |
|---|---|---|
| 10b4c79 (before) | 4511, 5068, 5200 | 2563, 3150, 2996 |
| wait skipped when nothing cached | 8747, 6632, 7543 | 4351, 3919, 3763 |
| plus delayed package start | 6940, 4469, 6445 | 2456, 2410, 1902 |

Warm reload: about 330 ms in every build.

## Same tree, old against new service worker, interleaved, throttled 10 Mbps

| Build | done (ms) |
|---|---|
| old | 1379, 1355, 1330, 1315 |
| new | 1344, 1429, 1288, 1296 |

Conclusion: no measurable gain, so both service worker changes were reverted. The cold path is dominated by the worker's 543 KB and the host load, not by the package. The next real cut is splitting the worker (engine parts loaded on first use), not the service worker.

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

## Freddie page host startup (2026-12-15)

Chromium through Playwright, CPU throttled 4x, service workers blocked, the page served by `startWebHost` on localhost, a stub provider, medians of 5 to 11 interleaved runs on a shared four-core machine (spread is large, so only the differences below a factor of two are noise).

| Case | Metric (ms) | Before | After |
|---|---|---|---|
| 40 stored sessions | `start()` | 725 | 362 |
| 40 stored sessions | first `session.list` answer | 337 | 38 |
| 40 stored sessions | gm fs operations during start and list | 85 exists, 80 read, 80 stat | 3 to 5 exists, 2 stat |
| empty store | shell engine ready | 761 | 449 |
| empty store | host import | 213 | 194 |
| empty store | `start()` | 366 | 319 |
| iframe, UI opens after 1.5 s | tunnel request to response | 699 | 19 |
| iframe, request right after `ready` | tunnel request to response | 620 | 608 |

`host.js` is 1,194,789 bytes before and 999,789 after (gzip 324,972 and 296,151; brotli 266,944 and 243,357). Per-plugin apply time sums to about 170 ms of `start()` for the 61 fibers; the cordis context (a stack capture per injected property read, about 2,400 per boot and first prompt) is about 40% of boot JavaScript.

Tried and dropped: splitting the preset-only plugins into lazy chunks (only 72 KB was reachable only from them, 30 chunks, host import slower), and spawning the shell worker from a module script (the main-thread compile of the page bundle delays it; only the inline classic script runs early enough).

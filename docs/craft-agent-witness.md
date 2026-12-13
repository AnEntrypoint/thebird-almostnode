# Agent drives a craft app on the deployed site (2026-12-13)

Prompt typed into the terminal of https://anentrypoint.github.io/thebird-almostnode/ from a fresh browser profile (headless Chromium, nothing cached), provider OpenRouter with model `auto` (the key is free tier, so a free model ran):

    gm -p "use wordcraft to write a document"

Build cc3df46. Timeline from the page:

| Time | Craft row | Agent |
|---|---|---|
| 21 s | wordcraft · not loaded · idle | turn started |
| 41 s | loading 25/26 3.4/30.9 MB | open answered at once; the turn carried on |
| 61 to 141 s | loading 25/26 9.2 → 28.8/30.9 MB | waiting with `wait` |
| 153 s | wordcraft · 0.21.0 · ready | app running in the craft panel with `?control` |
| 293 s | ready | turn finished |

Final answer on the terminal:

    Created a document with Wordcraft and verified it by reopening it:
    - File: /workspace/document.docx (7,019 bytes)
    - Contents: "Hello World" / "This is a test document created with WordCraft." / "It has multiple paragraphs demonstrating the text.insert command."
    The reopened document shows 5 paragraphs / 18 words in Wordcraft.

`/workspace` afterwards: `document.docx`. No retry was needed on this run (the link did not stall).

## Stall and resume (local, same code)

A static host that stops sending the wordcraft wasm after 8,000,000 bytes: the loader logged `wordcraft-web-…_bg.wasm: no bytes for 30 s at 8000000/32407318 bytes; resuming with Range`, fetched the rest with `Range: bytes=8000000-`, verified the sha256 and activated 0.21.0. `open` answered in 6 ms while the download ran.

## Range on GitHub Pages

Pages sends the mirrored `.br` files gzip-encoded and counts ranges in gzip bytes, so a decoded byte offset cannot be resumed there: such a file starts again after a stall, and a 416 restarts the file (94aa256; the first version asked for a range past the end of pdfcraft's `models/text-recognition.onnx`, HTTP 416). A host that sends files unencoded gets the Range resume.
## pdfcraft from a cold profile (deployed 4d4d530 and 94d10e4)

The owner's report: on web-xfce pdfcraft failed with `models/text-recognition.onnx: HTTP 416`. Cause: Pages sends that file gzip-encoded, `content-length` was the gzip size, and the first stall-retry version read the complete file (9,025,369 bytes) as cut short and asked for a range past the gzip end. Fixed in 94aa256; witnessed with a fresh profile on the deployed site through the agent's tool:

| Step | Result |
|---|---|
| open | answered at once, phase loading |
| models/text-recognition.onnx | 0.5 → 6.6 → 9,025,369 of 9,025,369 bytes, sha256 ok, no retry |
| pdfcraft-web…_bg.wasm | streamed to 28,428,348 bytes |
| all 40 files | cached and verified, 0.23.2 active, control ready (147 s) |
| commands | 238 ids |
| inspect | the app state (home screen, no document) |
| render | /workspace/pdfcraft-render.png, 1305 × 520 PNG |

Two more fixes found on the way: `window.pdfcraft` names the app's canvas (id pdfcraft) before the app puts its API on it, so an app now counts as running only once a control method is callable (4d4d530); pdfcraft answers only after a frame and draws on mouse input, so the wake sends mouse moves as well as pointer moves (1a58deb); its `screenshot()` rejects its own default argument, so a failing method falls back to the `request` channel (94d10e4).

## Every file of every mirrored app (deployed mirror, fixed loader in Node, gzip decoding as in a browser)

| App | Version | Phase | Time (3 in parallel) | Retries |
|---|---|---|---|---|
| deckcraft | 0.20.0 | ready | 73 s | none |
| cadcraft | 0.21.0 | ready | 113 s | 1 (network error on a small file, retried) |
| designcraft | 0.22.0 | ready | 169 s | none |
| figcraft | 0.20.0 | ready | 60 s | none |
| effectcraft | 0.26.0 | ready | 154 s | none |
| gridcraft | 0.20.0 | ready | 66 s | none |
| filmcraft | 0.21.1 | ready | 90 s | none |
| photocraft | 0.24.6 | ready | 262 s | none |
| pdfcraft | 0.23.2 | ready | 338 s | none |
| soundcraft | 0.21.0 | ready | 58 s | none |
| lightcraft | 0.22.0 | ready | 537 s | none |
| wordcraft | 0.21.0 | ready | 240 s | none |
| vectorcraft | 0.25.3 | ready | 404 s | none |

Every app reached ready, which means every file downloaded, decoded and matched its sha256.

## Known gap

A page whose service worker is already running keeps serving the site package it holds in memory after a deploy, until the worker restarts; a fresh profile, or a later visit, gets the new build. The witnesses above use fresh profiles.

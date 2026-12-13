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

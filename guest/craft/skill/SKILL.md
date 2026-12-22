---
name: craft
description: Read, make, change and convert documents, spreadsheets, presentations, PDF files, technical drawings and sound projects from the command line, and open them for the user in the craft apps. Use it for docx, odt, rtf, xlsx, ods, csv, pptx, pdf, dxf, dwg and audio files.
---

## Commands

| Program | Files |
|---|---|
| `wordcraft-cli` | docx, odt, rtf |
| `gridcraft-cli` | xlsx, ods, csv, tsv |
| `deckcraft-cli` | pptx |
| `pdfcraft-cli` | pdf |
| `cadcraft-cli` | dxf, dwg |
| `soundcraft-cli` | wav, flac, mp3, scraftz |

`<program> --help` lists what it can do. `run` changes a file, and `<program> commands` lists the commands it takes; for PDF files that is `pdfcraft-cli tools`. The first start of a program unpacks it and takes up to 20 seconds; later starts are quick.

```sh
gridcraft-cli convert a.csv b.xlsx
pdfcraft-cli text report.pdf
```

## Windows

`gridcraft budget.xlsx` opens the file in a window for the user, and so do `wordcraft`, `deckcraft`, `pdfcraft`, `cadcraft`, `soundcraft`, `photocraft`, `vectorcraft`, `filmcraft`, `figcraft`, `designcraft`, `effectcraft` and `lightcraft`. `open <file>` picks the app. A window asks the user before it saves over a file that changed on disk.

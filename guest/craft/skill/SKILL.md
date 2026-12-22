---
name: craft
description: Read, make, change and convert documents, spreadsheets, presentations, PDF files, technical drawings and sound projects from the command line, and open them for the user in the craft apps. Use it for docx, odt, rtf, xlsx, ods, csv, pptx, pdf, dxf, dwg and audio files.
---

## Commands

| Program | Reads | Writes | Parameters of a command |
|---|---|---|---|
| `wordcraft-cli` | docx, doc, odt, rtf, html, md | docx, odt, rtf, html, md, pdf, png | `commands --json` |
| `gridcraft-cli` | xlsx, xls, ods, csv, tsv | xlsx, csv, tsv, html, pdf | `commands --search TEXT` |
| `deckcraft-cli` | pptx | pptx, pdf, png, md | `describe COMMAND` |
| `pdfcraft-cli` | pdf | pdf, png | `tools`, a JSON list for `jq` |
| `cadcraft-cli` | dxf, dwg, svg | dxf, dwg, svg, pdf, png | `commands`, a JSON list for `jq` |
| `soundcraft-cli` | wav, flac, mp3, m4a, scraft | wav, flac, aiff, scraft | `describe COMMAND` |

The first start of a program unpacks it and takes up to 20 seconds; later starts are quick. `<program> --help` lists the rest.

`convert IN OUT` changes the kind of a file, and makes a new one from text:

```sh
wordcraft-cli convert notes.md notes.docx
gridcraft-cli convert table.csv table.xlsx
```

`run` opens a file, does the commands in order and saves. If one fails, nothing is saved. Every program names its files in its own way:

```sh
wordcraft-cli run --file notes.docx --cmd 'edit.replaceAll={"text":"first","with":"second"}' --save notes.docx
gridcraft-cli run --in table.xlsx --cmd 'cell.set={"cell":"B3","input":"=SUM(B1:B2)"}' --out table.xlsx
deckcraft-cli run --cmd 'slide.new={"layout":"titleAndContent","title":"Results","body":"Up 4 %"}' --save deck.pptx
deckcraft-cli run --in deck.pptx --cmd 'slide.delete={"index":0}' --save deck.pptx
cadcraft-cli run --metric --cmd 'circle {"center":[20,20],"radius":7}' --save plan.dxf
cadcraft-cli run plan.dxf --script 'LINE 0,0 100,0 100,50\n' --save plan.dxf --in-place
```

For a PDF file, `edit` changes pages, and `run --script` does everything else:

```sh
wordcraft-cli convert notes.docx notes.pdf
pdfcraft-cli edit notes.pdf --out turned.pdf --rotate 1:90
echo '[{"tool":"doc_open","args":{"path":"notes.pdf"}},{"tool":"text_replace","args":{"doc":1,"find":"second","replace":"one"}},{"tool":"doc_save","args":{"doc":1}}]' > steps.json
pdfcraft-cli run --script steps.json
pdfcraft-cli tools | jq '.[] | select(.name == "text_replace")'
```

Read the answer of `text_replace`: `replaced` counts the places it changed. A PDF file often holds only the letters it shows, so a text with other letters is `skipped`; then change the document that the PDF was made from.

Look at the result before you say that it is done:

```sh
wordcraft-cli text notes.docx
gridcraft-cli cat table.xlsx
deckcraft-cli render deck.pptx --slide 0 slide.png
pdfcraft-cli text notes.pdf
cadcraft-cli convert plan.dxf plan.png
```

## Sound

A session is a `.scraft` file beside a folder `Audio Files`. SoundCraft's window opens and saves both in one zip file, `.scraftz`, which the program does not read:

```sh
soundcraft-cli run --cmd 'file.import_audio={"path":"tone.wav"}' --save mix.scraft --bounce mix.wav
zip -0qr mix.scraftz mix.scraft 'Audio Files'
```

## Windows

`gridcraft budget.xlsx` opens the file in a window for the user, and so do `wordcraft`, `deckcraft`, `pdfcraft`, `cadcraft`, `soundcraft`, `photocraft`, `vectorcraft`, `filmcraft`, `figcraft`, `designcraft`, `effectcraft` and `lightcraft`. `open <file>` picks the app. The last seven have no program for the command line.

A window shows what you changed in its file when the user goes back to it, unless it holds changes of the user. It asks the user before it saves over a file that changed on disk.

FilmCraft exports QuickTime files (ProRes, DNxHR, Motion JPEG), GIF and sound. Its H.264 export fails in the browser.

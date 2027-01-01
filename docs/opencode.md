# opencode in the page

`opencode` in the terminal runs opencode 2.6.7 on the browser's own JavaScript engine, in a worker beside the shell. There is no emulator.

- `opencode` opens opencode's full-screen interface. It takes `-c`, `-s <id>`, `--fork`, `--agent`, `-m provider/model`, `--prompt`, `--auto` and a directory. Ctrl-P lists its commands, Esc twice stops an answer, Ctrl-D leaves.
- `opencode chat`: a line-by-line chat for a small screen or a plain terminal. `/help` lists its commands.
- `opencode run "message"`: one turn. On a terminal, when nothing printed before it on the command line and its output goes to the screen (no pipe, redirection, subshell or function around it), the answer and tool notes appear as they arrive; otherwise the output is collected and appears when the turn ends.
- Its file tools read and write the shell's files. Its shell tool and its search run in the page's bash (just-bash), so what that shell lacks, opencode lacks too.
- A model's reply is waited for as long as it takes: the page's opencode has no default limit on it (opencode on a computer gives up after 5 to 15 minutes of silence). A `headerTimeout` or `chunkTimeout` you set on a provider or model still applies. A shell command of opencode's that runs past its 2 minutes moves to the background and keeps running.
- Keys and the default model come from the page's Settings ([providers.md](providers.md)), the environment (`export OPENROUTER_API_KEY=...`) or `opencode auth login`. A saved or exported key's model is the default. A page reaches only providers that accept web pages.
- With no key at all, opencode offers its own free models, as on a computer. opencode.ai accepts no web page, so those requests (and Zen and Go with a key of theirs) go through the [Birdman](https://github.com/AnEntrypoint/birdman) extension, 0.5.0 or later: install it and click its toolbar button on the tab that runs opencode (on the desktop, the desktop's tab), or list the site in its options. They leave from your browser with the headers opencode set and no cookie; opencode.ai may still refuse them. Without the extension the error says what to do.
- Sessions are kept by the browser. Every terminal and browser tab of one sandbox shares one opencode: the first to use it runs it and the others talk to it. When that terminal closes, the next takes over; an answer it was streaming stops, so ask again. It keeps the keys, variables and Settings it started with while it is busy, and a `run` from a terminal with other ones says so.
- opencode is told what this shell can and cannot do, and about the `desktop` command, through `/opt/thebird/shell.md`, added to its `instructions`. Your own instructions and config stay as they are.
- In a frame whose page is not cross-origin isolated (web-xfce's terminal) there is no shared memory: the worker then reads files through a synchronous request that the service worker forwards to the shell. It needs no setup.

The full-screen interface draws with OpenTUI's library compiled to WebAssembly. Code is highlighted for JavaScript, TypeScript, Markdown, Zig, Bash, C, C++, C#, CSS, diff, Go, HTML, Java, JSON, Kotlin, Lua, Make, PHP, Python, Ruby, Rust, Scala, Swift, TOML, XML and YAML (grammars and queries pinned in `scripts/opentui-wasm/source.json`); other languages show plain. It has no sounds, image previews or interface plugins.

The bundles carry no `using` declarations and define `Symbol.dispose` where the browser has none, because Safari before 27.3 has neither.

About 7 MB is fetched in the background once the page is idle, unless the browser reports data saver, a cellular or a 2G/3G connection, and is kept, so the first `opencode` starts at once and works offline. A grammar is fetched when its language first appears, then kept too. A relay serving `web/` unbuilt needs `npm run opencode` once.

## The web interface

`web/opencode/gui.html` is opencode's own web interface (what `opencode serve` answers with on a computer), on the same server as the terminal: the same sessions, keys, Settings and models. Open it in a tab, or in a window of a desktop that frames the site; `?sandbox=<id>` picks the sandbox.

- Nothing is typed in to open it. The page starts a shell worker of its own, in `/workspace`, with the Settings' keys and the shell's startup files, and takes a port to the sandbox's one opencode server, starting that server if nothing has yet (`web/opencode/gui.js`). It reloads when the Settings change while it is idle.
- Whatever opens first runs the server, and closing it moves the server to another, as between terminals. While the interface's page runs it, opencode's commands run in that page: what only a terminal page does (the craft panel, the list of local servers) is not there.
- Its terminal panel needs a pseudo-terminal, which a page does not have: it says "Couldn't create a terminal". The socket over which opencode opens files and diffs in the interface's panels is not connected either, so opencode does not get those tools.
- Its files, about 60 MB, come from the site as the interface asks for them and are not kept for offline use.

The build takes the interface out of the `@opencode/cli-linux-x64` npm package pinned in `scripts/opencode-pin/gui.json`, checked against its sha512 and read without being run (`scripts/opencode-gui.mjs`), into `web/vendor/opencode/gui/` with opencode's `LICENSE` and `THIRD_PARTY_NOTICES.md`. It leaves out opencode's service worker and adds one script to `index.html`. The first build downloads 129 MB.

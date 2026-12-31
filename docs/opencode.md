# opencode in the page

`opencode` in the terminal runs opencode 2.6.7 on the browser's own JavaScript engine, in a worker beside the shell. There is no emulator.

- `opencode` opens opencode's full-screen interface. It takes `-c`, `-s <id>`, `--fork`, `--agent`, `-m provider/model`, `--prompt`, `--auto` and a directory. Ctrl-P lists its commands, Esc twice stops an answer, Ctrl-D leaves.
- `opencode chat`: a line-by-line chat for a small screen or a plain terminal. `/help` lists its commands.
- `opencode run "message"`: one turn. On a terminal, when nothing printed before it on the command line and its output goes to the screen (no pipe, redirection, subshell or function around it), the answer and tool notes appear as they arrive; otherwise the output is collected and appears when the turn ends.
- Its file tools read and write the shell's files. Its shell tool and its search run in the page's bash (just-bash), so what that shell lacks, opencode lacks too.
- A model's reply is waited for as long as it takes: the page's opencode has no default limit on it (opencode on a computer gives up after 5 to 15 minutes of silence). A `headerTimeout` or `chunkTimeout` you set on a provider or model still applies. A shell command of opencode's that runs past its 2 minutes moves to the background and keeps running.
- Keys and the default model come from the page's Settings ([providers.md](providers.md)), the environment (`export OPENROUTER_API_KEY=...`) or `opencode auth login`. A page reaches only providers that accept web pages; opencode's own Zen and Go models do not.
- Sessions are kept by the browser. Every terminal and browser tab of one sandbox shares one opencode: the first to use it runs it and the others talk to it. When that terminal closes, the next takes over; an answer it was streaming stops, so ask again. It keeps the keys, variables and Settings it started with while it is busy, and a `run` from a terminal with other ones says so.
- opencode is told what this shell can and cannot do, and about the `desktop` command, through `/opt/thebird/shell.md`, added to its `instructions`. Your own instructions and config stay as they are.
- In a frame whose page is not cross-origin isolated (web-xfce's terminal) there is no shared memory: the worker then reads files through a synchronous request that the service worker forwards to the shell. It needs no setup.

The full-screen interface draws with OpenTUI's library compiled to WebAssembly. Code is highlighted for JavaScript, TypeScript, Markdown, Zig, Bash, C, C++, C#, CSS, diff, Go, HTML, Java, JSON, Kotlin, Lua, Make, PHP, Python, Ruby, Rust, Scala, Swift, TOML, XML and YAML (grammars and queries pinned in `scripts/opentui-wasm/source.json`); other languages show plain. It has no sounds, image previews or interface plugins.

The bundles carry no `using` declarations and define `Symbol.dispose` where the browser has none, because Safari before 27.3 has neither.

About 7 MB is fetched in the background once the page is idle, unless the browser reports data saver, a cellular or a 2G/3G connection, and is kept, so the first `opencode` starts at once and works offline. A grammar is fetched when its language first appears, then kept too. A relay serving `web/` unbuilt needs `npm run opencode` once.

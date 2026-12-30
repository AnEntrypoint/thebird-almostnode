# opencode in the page

`opencode` in the terminal runs opencode 2.6.7 on the browser's own JavaScript engine, in a worker beside the shell. There is no emulator.

- `opencode` opens opencode's full-screen interface. It takes `-c`, `-s <id>`, `--fork`, `--agent`, `-m provider/model`, `--prompt`, `--auto` and a directory. Ctrl-P lists its commands, Esc twice stops an answer, Ctrl-D leaves.
- `opencode chat`: a line-by-line chat for a small screen or a plain terminal. `/help` lists its commands.
- `opencode run "message"`: one turn. On a terminal, when nothing printed before it on the command line and its output goes to the screen (no pipe, redirection, subshell or function around it), the answer and tool notes appear as they arrive; otherwise the output is collected and appears when the turn ends.
- Its file tools read and write the shell's files. Its shell tool and its search run in the page's bash (just-bash), so what that shell lacks, opencode lacks too.
- Keys and the default model come from the page's Settings ([providers.md](providers.md)), the environment (`export OPENROUTER_API_KEY=...`) or `opencode auth login`. A page reaches only providers that accept web pages; opencode's own Zen and Go models do not.
- Sessions are kept by the browser, one opencode per sandbox at a time.
- In a frame whose page is not cross-origin isolated (web-xfce's terminal) there is no shared memory: the worker then reads files through a synchronous request that the service worker forwards to the shell. It needs no setup.

The full-screen interface draws with OpenTUI's library compiled to WebAssembly. Code is highlighted for JavaScript, TypeScript, Markdown, Zig, Python, Bash, JSON, YAML, Rust and Go; other languages show plain. It has no sounds, image previews or interface plugins.

The bundles carry no `using` declarations and define `Symbol.dispose` where the browser has none, because Safari before 27.3 has neither.

The first `opencode` downloads about 7 MB; a grammar follows when its language first appears. A relay serving `web/` unbuilt needs `npm run opencode` once.

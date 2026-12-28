# opencode in the page

`opencode` in the terminal runs opencode 2.6.7 on the browser's own JavaScript engine, in a worker beside the shell. There is no emulator.

- `opencode` or `opencode chat`: a line-by-line chat. `/help` lists its commands, Esc stops an answer, Ctrl-D leaves.
- `opencode run "message"`: one turn; its output appears when the turn ends.
- Its file tools read and write the shell's files. Its shell tool and its search run in the page's bash (just-bash), so what that shell lacks, opencode lacks too.
- Keys come from the environment (`export OPENROUTER_API_KEY=...`) or `opencode auth login`. A page reaches only providers that accept web pages; opencode's own Zen and Go models do not.
- Sessions are kept by the browser, one opencode per sandbox at a time.
- In a frame whose page is not cross-origin isolated (web-xfce's terminal) there is no shared memory: the worker then reads files through a synchronous request that the service worker forwards to the shell. It needs no setup.

opencode's full-screen interface needs a native drawing library that a page cannot load, so it is not offered here.

The first `opencode` downloads about 4.5 MB. A relay serving `web/` unbuilt needs `npm run opencode` once.

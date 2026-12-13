# The gm agent runs on gm-lib (2026-12-13)

thebird-almostnode's gm agent is the gm-lib package, pinned at f50b3c9 (`github:AnEntrypoint/gm-lib#f50b3c9`). thebird keeps its page adapter and its tools: web/gm-host.js, web/gm-host-tools.js, web/gm-in-page.js, web/gm-code-runner.js and web/gm-sdk.js. The 30 web/gm-*.js copies were removed.

## Parity

- The system prompt is byte-identical to the old page prompt (16,956 characters, sha256 prefix 699025d6e6286f7f). test/gm-lib-parity.test.mjs pins it.
- The page offers the same 16 tools in the same order, thebird's tools before run_code (test/gm-lib-parity.test.mjs).
- The session folder is still /workspace/.gm/sessions.
- gm-lib's own suite passes (68 of 68). thebird's gate passes: npm test 81 of 81, npm run lint:comments 0, and the page build succeeds with gm-lib resolved from the repo.

## Differences found (see hyperagent/specs/queue/gm-lib.md)

- `fs_read` in a run_code body returns the bare base64 string; thebird's old verb returned `{ base64 }`. thebird's test now asserts the bare string. A body written against the old shape gets undefined.
- A wrong argument type returns `{ ok: false, code: 'EINVAL', error }` inside the body (gm-lib's schema check).
- The page bundles grew: terminal 230 KB to 243 KB gzipped, shell worker 543 KB to 577 KB, because gm-lib declares no sideEffects and the worker carries the TUI.
- A plain createGm offers run_code alone (surface defaults to code). thebird's SDK and page set surface 'all'.

## Live witness on the deployed site (commit 161894d, Pages run 151031391402)

Fresh profile, headless Chromium, provider OpenRouter with model auto (free tier, so a free model answered).

| Check | Result |
|---|---|
| Page loads, THEBIRD_GM_TOOLS wired | yes, surface wired and prompt normal-computer |
| `gm check` | gm ready: openrouter/auto (openai-chat-completions); key set; tools read_file, glob_files, grep_files, edit_file, write_file, Bash, AskUserQuestion, thebird_pane, thebird_run, thebird_ports, thebird_layout, thebird_craft, thebird_desktop, thebird_register, thebird_unregister, run_code, Agent |
| Owner's prompt "use wordcraft to write a document" | the agent opened wordcraft (the craft row went from loading 17/26 to 25/26 at 30.9 MB to 0.21.0 ready at 261 s), created a document with file.new, inserted text with text.insert, saved it with file.saveAs to /workspace/wordcraft-document.docx (7,158 bytes), reopened it with file.open and inspected it, then answered with the result |
| /workspace after the turn | .gm/, package.json, wordcraft-document.docx |
| gm TUI takeover | `gm` sets the page to the TUI (tui=gm), renders the gm-lib footer (openrouter/auto, session id, full access · auto), and a double Ctrl-C exits it (the flag clears) |

Note on the run: my witness loop waited for its deadline after the answer rather than stopping at it. The answer itself arrived at about 302 s.

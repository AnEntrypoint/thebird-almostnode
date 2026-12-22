# The in-page shell

The terminal and every agent tool call run bash scripts in a Web Worker. just-bash 3.6.5 parses and runs them; thebird patches it when it is vendored and supplies most of the commands. The target is GNU bash and its tools: when the page prints something else, the page is wrong, unless [Differences kept](#differences-kept) lists it.

## Two shells

`createShell({ lasting })` in `web/bash-shell.js` makes one. The worker (`web/shell-worker.js`) has two on one file system:

| | Terminal (`lasting: true`) | Tool shell |
| --- | --- | --- |
| Kept between lines or calls | Everything a bash session keeps: functions, arrays, aliases, options, read-only names, traps excepted, file descriptors from 3 up, the directory stack, `hash`, completion specs, history | Variables (exported or not), arrays, the folder and the directory stack |
| An unfinished command | Waits for the rest with a `> ` prompt; Ctrl-C and Ctrl-D drop it | Runs as `bash -c` runs it: a syntax error, or a warning for an open here-document |

The tool shell drops functions, aliases and options so that one call cannot break the next. `sessionOf` and `variablesOf` in `web/shell-state.js` are the two lists. An `EXIT` trap runs at the end of the line or call that set it.

The engine's parser alone decides whether a command is finished (`unfinished` in `scripts/engine-pin/engine-syntax.mjs`). Do not add a pattern that looks for `<<` or a quote: one did, and `echo "a << b"` swallowed every later call.

## The engine patches

`scripts/engine-pin/engine-resolve.mjs` applies them while `scripts/vendor.mjs engine-deps` bundles just-bash. Each is a pattern with an expected count, so a new just-bash version that moves the code fails the build instead of losing a fix. Names the patches add start with `__thebird`.

| File | What it corrects |
| --- | --- |
| `engine-resolve.mjs` | `[!…]` patterns, `extglob`, `BASH_SOURCE`, `set -x` traces, ERR traps, `select`, `"$@"` as a command, `$BASH_COMMAND`, `$'…'` quoting, order by code point, bytes that are not UTF-8 |
| `engine-syntax.mjs` | Syntax errors with bash's text and line, commands before the error still run, here-document warnings, unfinished input |
| `engine-shell.mjs` | Names and line numbers in messages, `set`, `shopt`, `exec`, `test`, `return`, `shift`, `set -u`, read-only names, `$$` and `$PPID` |
| `engine-builtins.mjs` | Options and usage lines of every builtin, `disown`, `fg`, `bg`, `times`, `caller`, `enable`, "Not a directory" and "Too many levels of symbolic links" |
| `engine-descriptors.mjs` | File descriptors: `exec 3>f`, `<>`, `{fd}<f`, process substitution, standard input shared by the commands of a loop, traps at the end of a shell |
| `engine-functions.mjs` | `declare -f`, `type`, `export -f` |
| `engine-glob.mjs` | Wildcards, `globstar`, `dotglob`, `GLOBIGNORE`, `~user`, `~+`, `compgen -G` |
| `engine-readers.mjs` | A writer that never ends stops when its reader has left the pipe (`yes \| head -1`) |
| `engine-state.mjs` | Copying a shell's state out and back in, `hash` |
| `engine-commands.mjs` | `REPLACED`: just-bash's own versions of the commands the page defines are left out of the bundle |

To look at the patched source, run the plugin's `onLoad` on `scripts/engine-pin/node_modules/just-bash/dist/bundle/browser.js`.

## Commands

`UTILITIES` in `web/shell-utilities.js` maps a name to `async (args, ctx) => result`. Others are registered in `web/node-engine.js`, and page programs (`curl`, `git`, `python3`, `sqlite3`, `make`, `gm`) in `web/builtins.js`. `jq` is the real jq 1.8.2 compiled to WebAssembly (`web/jq-engine.js`, vendor row `jq`).

A new command uses the shared parts, so that its wording follows GNU's:

- `parseOptions` (`web/shell-options.js`): short and long options, abbreviations, the "Try '… --help'" line.
- `reporter` (`web/shell-report.js`): output, errors in order, the exit status.
- `look` (`web/shell-paths.js`): a file and, when it cannot be read, the reason.
- `gnuQuote`, `quotef` (`web/shell-quote.js`): names in messages.
- `launch` (`web/shell-run.js`): running another command (`xargs`, `env`, `nice`, `find -exec`), with 126 and 127.
- `clockOf` (`web/zoned-date.js`): dates in `$TZ`, else the browser's zone.
- `readerOf` (`web/shell-reader.js`): reading input as it arrives and stopping when nobody reads the output.

`<command> --version` names the GNU release the command follows, then the in-page shell.

## Text and bytes

A command's standard input and a file's contents are byte strings (one character per byte). Text in the shell is ordinary text in which a byte that is not UTF-8 is a lone surrogate, U+DC00 plus the byte, so a variable, an argument or a file name keeps it. `textBytes`, `asStdin`, `stdinBytes` and `fileBytes` (`web/shell-bytes.js`) convert; a command that returns bytes sets `stdoutKind: 'bytes'`.

## Order of output

The page shows one stream, so each top-level command's standard error joins its standard output where it ran. Under `2>&1` the shell sets `__thebird_merged`, and the commands listed in `ORDERED` (`web/shell-order.js`) write both streams in the order they happen. Variables that start with `__thebird_` are hidden from `env`, `set` and programs.

## Processes, signals and jobs

- Every shell, `node` program and job has its own pid and parent (`web/shell-process.js`, `web/shell-live.js`). `$$` stays the same in a subshell; `$BASHPID` does not.
- `cmd &`, at any depth, becomes a page job on its own interpreter with a copy of the shell's state (`jobControl` in `web/shell-jobs.js`, `startJob` in `web/bash-shell.js`). `wait`, `kill`, `jobs`, `disown`, `fg` and `bg` work on the jobs of the script that runs them (`ctx.jobScope`).
- `[N] started` is a notice of the page, outside the script's streams.
- A job that only runs commands into files writes them as it goes (`liveTargets`), so its log can be read while it runs. Other redirections are written when the command ends.
- `ps`, `pgrep`, `pkill` and `killall` list the running jobs with the arguments of the command each one runs (`web/shell-ps.js`). A job whose `node` program serves HTTP keeps running; killing it closes the server.
- `trap`, `kill -<signal> $$`, `timeout` and Ctrl-C deliver signals (`web/shell-trap.js`, `web/shell-timeout.js`).

## Stopping

Stopping a call (Ctrl-C, `cancelBash`, a tool timeout, `job_kill`) stops everything it started, and the stop belongs to the call's whole process tree. Every call and job runs on its own interpreter bound to one run (`createRun` in `web/shell-wrap.js`). Stopping a run flips `run.aborted` before anything else; after that every command dispatch (`abortGate`), file write (`writeGate`, `gateVfs`), `sleep` and new job is a no-op, and a `node` program loses its timers (`dispose` in `web/node-activity.js`). `cancel` also stops the jobs the cancelled call started; earlier jobs keep running.

- The output so far is returned, then `cancelled` (exit 130) or `error: resource limit exceeded: execution timeout` (124), then `[killed: stopped N running commands; nothing this call started is still running]`, or the names of the commands that did not confirm within 2 s (`withStopNote`, `SETTLE_MS`).
- `git`, `curl -o`, `wget`, `python3`, `sqlite3`, `gm` and `playwriter` write through their own modules and stop as fast as they honour their `AbortSignal`.
- A command that never yields (`node -e 'while (true) {}'`) cannot see a stop, so the page replaces the worker: 1.5 s after Ctrl-C (`replaceWorker` in `web/shell-client.js`), or for a tool call once the worker has also failed to answer a 1 s ping (`watchTool`). The call answers `cancelled: the command did not stop, so the shell was restarted (its working directory, variables and background commands are gone)`.

`spawn(line)` returns `{ done, kill, settle }`: `kill()` answers `{ killed, children }` at once, and `settle()` waits for the commands to end.

## Files

- `web/shims/fs.js` keeps inodes, hard links, modes, owners and times. A directory's time moves when an entry is added, removed or renamed. OPFS keeps no directory times, so a reload takes each from its newest entry.
- `/usr/bin`, `/bin`, and some of `/etc` and `/proc` are synthetic and read-only (`WorkspaceAdapter` in `web/node-fs.js`, `web/system-info.js`). Only the shell sees them, not a program's `fs`.
- A command named by a path runs the in-page command of its `#!` line, or `bash` without one (`web/shell-scripts.js`).

## Differences kept

- `bash --version` says 5.1; `${x/pat/&}` therefore does not insert the match.
- The user is `user` (1000). Modes are recorded and shown, but only the execute bit is enforced.
- `child_process.execSync`, `spawnSync` and `execFileSync` need a cross-origin isolated page ([node-in-page.md](node-in-page.md#synchronous-commands)).
- A killed job prints no `Terminated` or `Killed` line, and output it had not yet written is lost.
- A foreground `node server.js` returns once only its server is left, and the server keeps running; under `timeout` it stays in the foreground.
- `tar` handles gzip only, and `tar -tv`, `zip` and `git` ignore `$TZ`.
- `make --version` and the `--help` texts are the page's own.

## Checking a change

`test/shell-cases.test.mjs` runs the scripts in `test/fixtures/shell-cases.json` and compares the output, which was itself compared with bash 5.2, coreutils 9.4, findutils, diffutils 3.10, GNU sed, grep, tar and gzip, and jq. `test/shell-state.test.mjs` covers what lasts between calls, jobs, unfinished input and the terminal; `test/shell-semantics.test.mjs` covers the rest. To add a case, run the script in both shells and store the output only when they agree or the difference is one listed above.

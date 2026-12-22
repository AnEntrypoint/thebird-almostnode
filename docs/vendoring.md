# Vendoring

`scripts/vendor.mjs <row> [--verify]` regenerates or checks one committed bundle under `web/vendor/<row>/`; with no row it runs every row. `npm run vendor:<row>` and `npm run vendor:verify` are aliases, and `scripts/vendor-<row>.mjs` (named in each manifest as its `generator`) is a one-line alias that CI and old docs still call.

## Rows

`ROWS` in `scripts/vendor.mjs` is the table. A row is the data a source kind needs plus the fields every row shares:

| Field | Meaning |
| --- | --- |
| `source` | Kind: `git` or `npm` |
| `file` | The main output file in `web/vendor/<row>/` |
| `key` | The manifest key that records the main file: `{ name, sha256 }`, plus `bytes` when the row sets `bytes: true` |
| `assets` | Optional extra files (`npm` rows), recorded in `manifest.assets` |

Kinds:

- `git` (floosie, birdman): takes `entry` of the checkout named by the `env` variable (default `../<row>`) at its HEAD. Floosie is bundled with esbuild from an installed checkout and the manifest records `source`, `commit` and `builder`; a `verbatim` row (birdman, whose client is plain ESM that already runs in a page and a worker) is the committed blob byte for byte, so the manifest sha256 is the sha256 of `client/birdman.js` at `commit`, and the manifest records `source` and `commit`.
- `npm` (engine-deps, sqlite): `npm ci` in a temporary copy of `scripts/engine-pin/`, then bundles `entry` for `packages`. The lockfile is the pin, and the manifest records `builder` and the locked `packages`. A row with `resolve: true` (engine-deps) bundles through `engineResolve` (`scripts/engine-pin/engine-resolve.mjs`), which maps readable-stream's `process` and `buffer` to the pin's shims and takes `/workspace` out of just-bash's stderr path scrub (`keepWorkspacePaths`), and patches twenty-one more engine behaviors (`sedNthGlobal`, `patternBrackets`, `bashSource`, `abortKeepsOutput`, `sanitizedStderrAccounting`, `integerTestMessage`, `sourceTransforms`, `xtraceFirst`, `xtraceCompound`, `assignmentTrace`, `xtraceQuoting`, `arithmeticTrace`, `conditionalTrace`, `mergedPipelineStderr`, `errTraps`, `commandNameFields`, `substitutionState`, `utilityOptions`, `bashCommand`, `diffOptions`, `selectLoops`; AGENTS.md says what each fixes), each failing the build when the text it expects is not there exactly once; these changes are part of the build, so `--verify` and a rebuild agree. A row with `keepNames: true` (engine-deps) keeps function and class names through minification, because a program prints them: `util.inspect` names `PassThrough { … }` from the class.

Manifest key order is `generator`, the kind's head, the `key` entry, `assets`, the kind's tail. Output is byte-identical to the previous per-row scripts.

## Verify rule

`--verify` recomputes the sha256 of the main file and every asset and compares it with the manifest. The `npm` kind also checks that the manifest assets match the row and that every recorded package matches `scripts/engine-pin/package-lock.json`.

## Adding a row

A new bundle is one entry in `ROWS`, a one-line `scripts/vendor-<row>.mjs` (`await (await import('./vendor.mjs')).main('<row>');`) and a `vendor:<row>` script. A new source kind is one entry in `KINDS` with `produce(name, row)` returning `{ files, head, tail }` (`files` maps output names to bytes, the main file first), an optional `forbidden` pattern the main bundle must not match, and an optional `verify(name, row, manifest)`. `scripts/vendor-freddie.mjs` is not a row yet; it fits the `git` kind with a custom esbuild plugin and a richer manifest tail.

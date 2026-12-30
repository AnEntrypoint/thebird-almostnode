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
- `npm` (engine-deps, sqlite, file-tools): `npm ci` in a temporary copy of `scripts/engine-pin/`, then bundles `entry` for `packages`. The lockfile is the pin, and the manifest records `builder` and the locked `packages`. A row with `resolve: true` (engine-deps) bundles through `engineResolve` (`scripts/engine-pin/engine-resolve.mjs`), which maps readable-stream's `process` and `buffer` to the pin's shims and takes `/workspace` out of just-bash's stderr path scrub (`keepWorkspacePaths`); that change is part of the build, so `--verify` and a rebuild agree.

Manifest key order is `generator`, the kind's head, the `key` entry, `assets`, the kind's tail. Output is byte-identical to the previous per-row scripts.

## Keeping gm-lib and Freddie current

The `refresh-vendored` workflow runs daily and from the Actions tab. `scripts/refresh-vendored.mjs` moves the `gm-lib` pin in `package.json` and `package-lock.json` to the head of gm-lib's default branch when the files it ships differ, and rebuilds `web/vendor/freddie/` when gm-lib moved or Freddie changed under `framework/`, `packages/` or `apps/` (the test of `scripts/freddie-freshness.mjs`, which also stops a Pages deploy of a stale host). It moves thebird's pin only; `scripts/pin-gm-lib.mjs` still moves Freddie's and web-xfce's.

When something changed, the workflow runs the `test` and `browser` workflows on exactly those files, and only when both pass does it push `chore/refresh-vendored` and open or update its pull request. A failure leaves a failed run and no pull request. The same changes are never proposed twice, so closing the pull request rejects them until something newer appears.

Two limits come from GitHub:

- The pull request is opened with the workflow's own token, so GitHub holds its `test` and `browser` runs until someone with write access selects "Approve workflows to run".
- Creating it needs "Allow GitHub Actions to create and approve pull requests" in the repository's Actions settings. Without it the last job fails after pushing the branch.

## Verify rule

`--verify` recomputes the sha256 of the main file and every asset and compares it with the manifest. The `npm` kind also checks that the manifest assets match the row and that every recorded package matches `scripts/engine-pin/package-lock.json`.

## Adding a row

A new bundle is one entry in `ROWS`, a one-line `scripts/vendor-<row>.mjs` (`await (await import('./vendor.mjs')).main('<row>');`) and a `vendor:<row>` script. A new source kind is one entry in `KINDS` with `produce(name, row)` returning `{ files, head, tail }` (`files` maps output names to bytes, the main file first), an optional `forbidden` pattern the main bundle must not match, and an optional `verify(name, row, manifest)`. `scripts/vendor-freddie.mjs` is not a row yet; it fits the `git` kind with a custom esbuild plugin and a richer manifest tail.

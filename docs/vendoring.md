# Vendoring

`scripts/vendor.mjs <row> [--verify]` regenerates or checks one committed bundle under `web/vendor/<row>/`; with no row it runs every row. `npm run vendor:<row>` and `npm run vendor:verify` are aliases, and `scripts/vendor-<row>.mjs` (named in each manifest as its `generator`) is a one-line alias that CI and old docs still call.

## Rows

`ROWS` in `scripts/vendor.mjs` is the table. A row is the data a source kind needs plus the fields every row shares:

| Field | Meaning |
| --- | --- |
| `source` | Kind: `release`, `git` or `npm` |
| `file` | The main output file in `web/vendor/<row>/` |
| `key` | The manifest key that records the main file: `{ name, sha256 }`, plus `bytes` when the row sets `bytes: true` |
| `assets` | Optional extra files (`npm` rows), recorded in `manifest.assets` |

Kinds:

- `release` (birdman): downloads `asset` from the latest GitHub release of `repo` and passes it through `transform`. `BIRDMAN_RELEASE=<tag>` pins a tag; `BIRDMAN_CLIENT=<path>` uses a local file. The manifest records `source` and `release`.
- `git` (floosie): bundles `entry` of an installed checkout named by the `env` variable (default `../<row>`) with esbuild. The manifest records `source`, `commit` and `builder`.
- `npm` (engine-deps, sqlite): `npm ci` in a temporary copy of `scripts/engine-pin/`, then bundles `entry` for `packages`. The lockfile is the pin, and the manifest records `builder` and the locked `packages`.

Manifest key order is `generator`, the kind's head, the `key` entry, `assets`, the kind's tail. Output is byte-identical to the previous per-row scripts.

## Verify rule

`--verify` recomputes the sha256 of the main file and every asset and compares it with the manifest. The `npm` kind also checks that the manifest assets match the row and that every recorded package matches `scripts/engine-pin/package-lock.json`.

## Adding a row

A new bundle is one entry in `ROWS`, a one-line `scripts/vendor-<row>.mjs` (`await (await import('./vendor.mjs')).main('<row>');`) and a `vendor:<row>` script. A new source kind is one entry in `KINDS` with `produce(name, row)` returning `{ files, head, tail }` (`files` maps output names to bytes, the main file first), an optional `forbidden` pattern the main bundle must not match, and an optional `verify(name, row, manifest)`. `scripts/vendor-freddie.mjs` is not a row yet; it fits the `git` kind with a custom esbuild plugin and a richer manifest tail.

# Canonical web host and fx-programmed features

A thebird web host is the canonical local serving path for the built site. It serves `_site/` as a normal browser URL on `127.0.0.1:4173`, with the cross-origin isolation headers. The page runs the shell and `node` in the browser on almostnode (`web/node-engine.js`); Node only sends static files and hosts the registered sites. The older `bin/thebird-relay.js` remains as a source-tree terminal server for development, but it is not the canonical site-host path.

## Quick start

```bash
node scripts/build-pages.mjs
npm run host
```

Open `http://127.0.0.1:4173/`. The generated `index.html` loads the terminal bundle, which imports `web/features.js` and `web/features-bridge.js`. `web/features.json` registers a small fx-programmed demo card. Add `?featureProgram=1` to also run the feature demo and register a second visible card through the in-page bridge:

```text
http://127.0.0.1:4173/?featureProgram=1
```

The host prints its URL, root, isolation mode, PID and log path. It sends:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

These headers let SharedArrayBuffer and the OPFS/worker paths work in a normal browser tab. `--no-isolation` is a compatibility-only fallback for plain static asset inspection; do not use it for the terminal runtime.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run host` | Canonical: start the managed isolated host for `_site/` and print `http://127.0.0.1:4173/`. |
| `npm run host:status` | Print `running <url> pid <pid> root <root>`, or exit 1 with `stopped`. |
| `npm run host:check` | Check HTTP status, content types and COOP+COEP, and headless Chromium DOM including the fx-programmed visible features. |
| `npm run host:stop` | Stop only the host recorded for the same host, port and root. |
| `npm run host:serve` | Run the same isolated host in the foreground. |
| `npm start` | Legacy source-tree terminal relay; useful for direct `web/` development but not the canonical built-site host. |

All `bin/thebird-web-host.js` actions accept `--host`, `--port`, `--root` and, for compatibility, `--no-isolation`:

```bash
node bin/thebird-web-host.js start --host 127.0.0.1 --port 4173 --root _site
node bin/thebird-web-host.js status --host 127.0.0.1 --port 4173 --root _site
node bin/thebird-web-host.js stop --host 127.0.0.1 --port 4173 --root _site
```

## Browser runtime and vendor status

The in-page runtime is our own Node runtime in `web/engine/` with just-bash (`web/node-engine.js`); just-bash and the other third-party parts are bundled into `web/vendor/engine-deps/` by `scripts/vendor-engine-deps.mjs`. `web/builtins.js` routes `git`, `sqlite3`, `python3`, `pip`, `curl`, `wget`, `fx`, `playwriter` and `feature` to their in-page implementations, and `node`, `qjs`, `npm` and `npx` run on the engine.

## Visible feature API

`web/features.js` mounts `<aside id="features">` and defines `window.THEBIRD_FEATURES` (also `globalThis.thebird.features`):

```js
const id = window.THEBIRD_FEATURES.register('my-card', {
  title: 'My fx feature',
  description: 'Visible DOM content',
  status: 'ready',
  body: [
    { type: 'p', text: 'Hello from fx' },
    { type: 'button', id: 'hello', label: 'Press me' },
    { type: 'canvas', width: 180, height: 48, text: 'canvas' }
  ]
}, { source: 'fx' });

window.THEBIRD_FEATURES.update(id, { status: 'updated' });
window.THEBIRD_FEATURES.remove(id);
window.THEBIRD_FEATURES.list();
window.THEBIRD_FEATURES.clear();
```

Cards support plain text, arrays, safe HTML element specs, buttons and canvas elements. Register, update, remove, list and clear are idempotent; ids must match `[A-Za-z][A-Za-z0-9_-]*`. The registry emits `feature:registered`, `feature:updated`, `feature:removed` and button events through `THEBIRD_FEATURES.on` and matching DOM `CustomEvent`s.

`web/features.json` is a fetchable declarative request document. `web/features-bridge.js` exposes `applyFeatureRequest(payload)`, `loadFeatureRequests(url)` and `globalThis.THEBIRD_FEATURE_BRIDGE`. On page boot, the bridge fetches `features.json` and registers its requests; this is the small fx demo visible in headless Chromium DOM checks.

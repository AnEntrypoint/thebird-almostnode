# Browser tests

`test/browser/` boots the built site in a real browser and checks what a visitor does first: the shell runs commands, a file is still there after a reload, `opencode` opens its full-screen interface and leaves it, `gm` opens its terminal interface and answers, and the in-page Freddie host starts and answers. It also checks that no script of the built site needs syntax newer than ES2025, so a browser without the newest syntax can still load it. `npm test` does not include them.

```sh
node scripts/build-pages.mjs
npm run test:browser
```

`npm ci` installs Playwright; `npx playwright install --with-deps chromium` fetches a browser. `BROWSER_UNDER_TEST` picks `chromium` (the default), `firefox` or `webkit`, `SITE_DIR` another built site, and `TEST_RESULTS_DIR` where a failed test leaves its screenshot and its log of the terminal text, uncaught errors and console (`test-results/<browser>/`).

## What the tests depend on

- The site is served as GitHub Pages serves it: static files under a sub-path, without the `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers, so `sw.js` has to provide the isolation and the packed site.
- The browser's only proxy refuses every address but `127.0.0.1`, so no test can reach the internet.
- The model behind `gm` and Freddie is the scripted provider of `gm-lib/testing`, on `127.0.0.1`, with a made-up key.
- Each test has a new browser profile, and fails when the page throws.

## Browsers

The `browser` workflow builds the site once and runs the tests in Chromium, Firefox and WebKit on every push to `main` and every pull request; a failure uploads `browser-failures-<browser>`. The browser versions are those of the Playwright version pinned in `package.json`.

WebKit, like Safari, ignores `Cross-Origin-Embedder-Policy: credentialless`, so the page is not cross-origin isolated there and has no `SharedArrayBuffer`. The first test expects that in WebKit and isolation elsewhere; everything else it checks is the same in all three.

import { spawn, spawnSync } from 'node:child_process';
import { connect, createServer as createNetServer } from 'node:net';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startRelay } from '../../../src/relay.js';
import { closeBrowserTree, closeBrowserTrees, runTerminal, startBrowser, withTimeout } from '../../browser-driver.mjs';
import { vendorFloosie } from '../../vendor-floosie.mjs';
import { buildPages } from '../../build-pages.mjs';
import { COLD_START_MS, DEFAULT_CONTEXT_GROUPS, GRAPHEMES, GROUP_BUDGET_MS, JOBS, LIVE_UNAVAILABLE, OPENROUTER_MODELS_URL, OPENROUTER_URL, PAGE_TOOLS, SITE_TYPES, TUI_PALETTE_RESIZE_SETTLED, TUI_RESIZE_SETTLED, TUI_SCREEN, TUI_STATE, TUI_TITLE, alive, binRunner, browserFor, check, chrome, craftCli, current, disposeContext, dotenvValue, fetchWithFallback, freeModels, freePort, getRelay, group, groups, haveChrome, heavyTail, listening, liveCheck, liveProvider, liveRun, liveVerdict, loadAverage, pollAnswer, profileDir, providerVerdict, reapBrowserTrees, registryNet, root, runAt, runGroup, runHeavy, scope, scratchDir, scratchDirs, servePages, serveThenStop, services, shared, sharedBrowserFor, sharedBrowserStart, sharedPages, sharedProfile, skip, skipLive, spawnedPids, startChatStub, startProviderStub, stopPid, terminal, trackPid, webhostCli, webserverCli, within } from '../shared.mjs';

group('retired-artifacts', async () => {
const gone = ['web/edge-builtin.js', 'web/edge-in-page.js', 'web/npm-edge.js', 'web/fx-in-page.js', 'web/fx-tui.js', 'web/ghostty-screen.js', 'web/quickjs-in-page.js', 'web/vendor/edge', 'web/vendor/fx', 'web/vendor/ghostty', 'web/vendor/npm', 'web/vendor/npm-cli', 'web/vendor/quickjs', 'scripts/vendor-edge.mjs', 'scripts/vendor-fx.mjs', 'scripts/edge-pin.json'];
const present = gone.filter((path) => existsSync(join(root, path)));
check('the edge.js runtime, the fx agent, ghostty and the quickjs wasm are retired: none of their files or vendor directories is in the tree', present.length === 0, present.join(' ') || 'all absent');
const dispatch = readFileSync(join(root, 'web', 'builtins.js'), 'utf8');
check('node, qjs, npm and npx are served by the engine and pi and sqlite3 by their in-page modules', ['./pi-in-page.js', './sqlite-in-page.js'].every((name) => dispatch.includes(name)) && !/edge|fx/i.test(dispatch), 'builtins.js imports pi-in-page and sqlite-in-page and names no edge or fx module');
});

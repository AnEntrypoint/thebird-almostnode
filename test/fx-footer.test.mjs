import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_DARK,
  THEME_LIGHT,
  RESET,
  buildCompactionLabel,
  buildCompletedTurnLabel,
  buildHintLine,
  buildLabel,
  buildProgressLabel,
  buildSessionStatusLine,
  buildTurnLabel,
  activityBlinkVisible,
  compactModelLabel,
  composeArgCompletionRow,
  composeDividerRow,
  composeHelpMenuHintRow,
  composeHintRow,
  composeInputRows,
  composeSlashMenuHeaderRow,
  composeSlashMenuHintRow,
  composeSlashMenuRow,
  composeSteeringMessageRows,
  composeSteeringRows,
  composeWorkspaceIdentity,
  dangerStatusText,
  formatElapsed,
  formatTokenCountCompact,
  inlinePickerRowBudget,
  paintActivityLabel,
  renderActivity,
  renderFooter,
  renderFrame,
  renderHelpMenu,
  renderPrompt,
  renderSlashMenu,
  slashMenuColumnWidths,
  slashMenuLayout,
  steeringBannerRows,
  steeringMessageLayout,
  terminalSafe,
  themeFor,
  welcomeMessage,
} from '../web/fx-footer.js';
import { createEditor, stripAnsi, visibleWidth, visibleWidthIgnoringAnsi } from '../web/fx-input.js';
import { slashCompletions } from '../web/fx-commands.js';

const hint = (model, options = {}) => buildHintLine({ model, width: 80, ...options });
const AUTO = `${THEME_DARK.permissionAuto}auto${THEME_DARK.statusline}`;

test('hint line keeps status quiet by default and shows one orchestration BLUF', () => {
  assert.ok(!hint('openai/gpt-5', { width: 160 }).includes('fx run'));
  const bluf = 'fx run inspect · browser · running · tabs · step 1 0/2';
  const line = hint('openai/gpt-5', { width: 160, statusline: { orchestrationBluf: bluf } });
  assert.ok(line.includes('fx run inspect'));
  assert.equal(line.split('fx run').length - 1, 1);
});

test('hint line does not advertise queue or alternate steering shortcuts', () => {
  const line = hint('openai/gpt-5', { width: 120 });
  assert.ok(!line.includes('enter queue'));
  assert.ok(!line.includes('ctrl+enter steer'));
});

test('hint line hides effort when it is auto or the model has no effort support', () => {
  assert.equal(hint('anthropic/claude-opus-4.7', { modelSupportsEffort: true }), 'ask · opus 4.7');
  assert.equal(hint('openai/gpt-4o'), 'ask · gpt-4o');
  assert.equal(hint('openai/gpt-5', { effort: 'high' }), 'ask · gpt-5');
});

test('hint line uses a monochrome lightning marker for fast mode', () => {
  const line = hint('anthropic/claude-opus-4.8', { fast: true, effort: 'low', modelSupportsEffort: true });
  assert.equal(line, 'ask · opus 4.8 · low · ⚡︎');
  assert.equal(visibleWidthIgnoringAnsi(line), 25);
});

test('hint line uses one vivid yellow lightning marker for Ultrafast in both themes', () => {
  for (const light of [false, true]) {
    const theme = themeFor(light);
    for (const truecolor of [true, false]) {
      const options = { model: 'openai/gpt-6-astra', permissionMode: 'auto', effort: 'xhigh', modelSupportsEffort: true, light, truecolor };
      const line = buildHintLine({ ...options, width: 80, fast: true, statusline: { ultrafastIndicatorActive: true } });
      const yellow = truecolor ? '\x1b[38;2;255;204;0m' : '\x1b[38;5;220m';
      assert.equal(line, `${theme.permissionAuto}auto${theme.statusline} · gpt-6-astra · xhigh · ${yellow}⚡︎${theme.statusline}`);
      assert.equal(line.split('⚡︎').length - 1, 1);
      assert.equal(visibleWidthIgnoringAnsi(line), 31);
      for (let width = 0; width < 32; width += 1) {
        const clipped = buildHintLine({ ...options, width, statusline: { ultrafastIndicatorActive: true } });
        assert.ok(visibleWidthIgnoringAnsi(clipped) <= width, `width ${width}`);
      }
    }
  }
});

test('hint line shows effort when active', () => {
  assert.equal(hint('openai/gpt-5', { effort: 'high', modelSupportsEffort: true }), 'ask · gpt-5 · high');
});

test('hint line shows context usage with and without a known total', () => {
  const full = hint('anthropic/claude-opus-4.8', { modelSupportsEffort: true, statusline: { contextUsed: 43000, contextTotal: 1000000 } });
  assert.equal(full, 'ask · opus 4.8 · 43k/1000k 4%');
  assert.equal(hint('openai/gpt-5', { statusline: { contextUsed: 163000 } }), 'ask · gpt-5 · 163k');
});

test('hint line shows and clips the session title on a character boundary', () => {
  assert.equal(hint('openai/gpt-5', { width: 200, statusline: { sessionTitle: 'add a session name display' } }), 'ask · gpt-5 · add a session name display');
  const line = hint('openai/gpt-5', { width: 200, statusline: { sessionTitle: 'α'.repeat(41) } });
  assert.ok(line.startsWith('ask · gpt-5 · '));
  assert.equal(visibleWidth(line.slice('ask · gpt-5 · '.length)), 32);
  assert.equal(hint('openai/gpt-5', { statusline: { sessionTitle: null } }), 'ask · gpt-5');
});

test('hint line shows the workspace and Git branch', () => {
  const identity = { workspaceLabel: '/workspace/code/fx', gitBranch: 'feature/statusline' };
  assert.equal(hint('openai/gpt-5', { width: 100, statusline: identity }), 'ask · gpt-5 · /workspace/code/fx (feature/statusline)');
  assert.equal(hint('openai/gpt-5', { statusline: { workspaceLabel: '/tmp/plain-workspace' } }), 'ask · gpt-5 · /tmp/plain-workspace');
  assert.equal(hint('openai/gpt-5', { statusline: { workspaceLabel: '/tmp/fx', gitBranch: 'detached:0123456789ab' } }), 'ask · gpt-5 · /tmp/fx (detached:0123456789ab)');
});

test('hint line keeps workspace and branch readable at narrow widths', () => {
  const line = hint('openai/gpt-5', { width: 36, statusline: { workspaceLabel: '/a/very/long/path/to/fx-repo', gitBranch: 'feature/statusline' } });
  assert.equal(visibleWidthIgnoringAnsi(line), 36);
  assert.ok(line.startsWith('ask · gpt-5 · '));
  assert.ok(line.includes('fx-repo'));
  assert.ok(line.includes('feature/'));
  assert.ok(line.endsWith('…)'));
});

test('hint line workspace identity does not displace existing status segments', () => {
  const line = hint('anthropic/claude-opus-4.8', {
    width: 60,
    permissionMode: 'auto',
    fast: true,
    effort: 'xhigh',
    modelSupportsEffort: true,
    statusline: { workspaceLabel: '/a/very/long/path/to/the/active/workspace', gitBranch: 'feature/statusline', contextUsed: 1000, contextTotal: 100000 },
  });
  for (const part of ['xhigh', '⚡︎', '1k/100k 1%']) assert.ok(line.includes(part), part);
});

test('hint line keeps system labels and dot separators', () => {
  const line = hint('anthropic/claude-opus-4.8', {
    width: 256,
    hasApiKey: false,
    permissionMode: 'auto',
    fast: true,
    effort: 'low',
    modelSupportsEffort: true,
    statusline: { contextUsed: 43000, contextTotal: 1000000 },
  });
  assert.equal(line, `run /login · ${AUTO} · opus 4.8 · low · ⚡︎ · 43k/1000k 4%`);
});

test('hint line skips an over-capacity segment without a dangling dot', () => {
  assert.equal(hint('anthropic/claude-opus-4.7', { fast: true, modelSupportsEffort: true, capacity: 16 }), 'ask · opus 4.7');
});

test('hint line colors auto mode with the theme accent and clips by visible width', () => {
  assert.equal(hint('openai/gpt-4o', { permissionMode: 'auto' }), `${AUTO} · gpt-4o`);
  const light = hint('openai/gpt-4o', { permissionMode: 'auto', light: true });
  assert.equal(light, `${THEME_LIGHT.permissionAuto}auto${THEME_LIGHT.statusline} · gpt-4o`);
  assert.notEqual(THEME_LIGHT.permissionAuto, THEME_DARK.permissionAuto);
  const clipped = hint('openai/gpt-4o', { permissionMode: 'auto', width: 13 });
  assert.equal(clipped, `${AUTO} · gpt-4o`);
  assert.equal(visibleWidthIgnoringAnsi(clipped), 13);
  assert.ok(clipped.endsWith('gpt-4o'));
});

test('hint line shows a plan badge after the permission mode while plan mode is active', () => {
  assert.equal(hint('openai/gpt-4o', { statusline: { planModeActive: true } }), 'ask · plan · gpt-4o');
  assert.equal(hint('openai/gpt-4o'), 'ask · gpt-4o');
});

test('hint line renders full access with subdued permission styling', () => {
  const expected = `${THEME_DARK.permissionAuto}full access${THEME_DARK.statusline} · gpt-4o`;
  assert.equal(hint('openai/gpt-4o', { permissionMode: 'yolo' }), expected);
  assert.equal(hint('openai/gpt-4o', { permissionMode: 'full-access' }), expected);
  assert.equal(hint('openai/gpt-4o', { permissionMode: 'dontAsk' }), 'dontAsk · gpt-4o');
});

test('hint line is empty at width zero', () => {
  assert.equal(hint('openai/gpt-4o', { width: 0 }), '');
});

test('session status line reuses model, effort and context formatting', () => {
  const line = buildSessionStatusLine({
    model: 'google/gemini-3.8-flash',
    effort: 'high',
    modelSupportsEffort: true,
    statusline: { contextUsed: 12000, contextTotal: 100000 },
    width: 100,
  });
  assert.equal(line, 'gemini-3.8-flash · high · 12k/100k 12%');
});

test('compact model labels drop the provider and shorten Claude families', () => {
  assert.equal(compactModelLabel('anthropic/claude-opus-4.7'), 'opus 4.7');
  assert.equal(compactModelLabel('claude-sonnet-5'), 'sonnet 5');
  assert.equal(compactModelLabel('anthropic/claude-haiku-4.5'), 'haiku 4.5');
  assert.equal(compactModelLabel('anthropic/claude-instant'), 'instant');
  assert.equal(compactModelLabel('gpt-5'), 'gpt-5');
});

test('workspace identity clips path and branch by width', () => {
  const identity = { workspaceLabel: '/a/very/long/path/to/fx-repo', gitBranch: 'feature/statusline' };
  assert.equal(composeWorkspaceIdentity(identity, 22), '…fx-repo (feature/st…)');
  assert.equal(composeWorkspaceIdentity(identity, 0), null);
  assert.equal(composeWorkspaceIdentity({ workspaceLabel: '' }, 20), null);
  assert.equal(composeWorkspaceIdentity({ workspaceLabel: '/abc' }, 3), '…bc');
});

test('danger status prefers the full text and falls back to the compact text', () => {
  const base = { dangerStatus: 'full access is on', dangerStatusCompact: 'full' };
  assert.equal(dangerStatusText(base, 40), 'full access is on');
  assert.equal(dangerStatusText(base, 8), 'full');
  assert.equal(dangerStatusText(base, 2), '');
  for (const flag of ['approvalActive', 'questionHint', 'escClearArmed', 'escInterruptArmed', 'ctrlCPending']) {
    assert.equal(dangerStatusText({ ...base, [flag]: true }, 40), '', flag);
  }
});

const rowOptions = { width: 80, model: 'openai/gpt-5' };

test('hint row shows the status line on the left and notes on the right', () => {
  const row = composeHintRow({ ...rowOptions, workingNote: 'working', agentLabel: 'main' });
  assert.equal(row, `${THEME_DARK.statusline}ask · gpt-5${RESET}\x1b[67G${THEME_DARK.dim}working · main${RESET}`);
});

test('hint row replaces the status line while an exit is pending', () => {
  assert.equal(stripAnsi(composeHintRow({ ...rowOptions, ctrlCPending: true })), 'press ctrl+c again to exit');
  assert.equal(stripAnsi(composeHintRow({ ...rowOptions, ctrlDPending: true })), 'press ctrl+d again to exit');
});

test('hint row picks the longest interrupt hint that fits', () => {
  const plain = (width) => stripAnsi(composeHintRow({ ...rowOptions, width, escInterruptArmed: true }));
  assert.ok(plain(80).endsWith('esc again to interrupt'));
  assert.ok(plain(29).endsWith('esc esc interrupt'));
  assert.ok(plain(25).endsWith('esc esc'));
  assert.ok(plain(19).endsWith('esc esc'));
  assert.equal(plain(12), 'esc esc to i');
  assert.equal(stripAnsi(composeHintRow({ ...rowOptions, escClearArmed: true })).endsWith('esc again to clear'), true);
});

test('hint row shows danger status in the red style across the full width', () => {
  const row = composeHintRow({ ...rowOptions, dangerStatus: 'full access is on' });
  assert.ok(row.includes(`${THEME_DARK.red}full access is on${RESET}`));
  assert.ok(row.includes('\x1b[64G'));
});

test('hint row uses the question hint in the dim style and no right text', () => {
  const row = composeHintRow({ ...rowOptions, questionHint: 'enter answer', workingNote: 'working' });
  assert.equal(row, `${THEME_DARK.dim}enter answer${RESET}`);
});

test('hint row drops right text that does not fit', () => {
  const row = composeHintRow({ ...rowOptions, width: 14, workingNote: 'a very long note indeed' });
  assert.ok(!/\x1b\[\d+G/.test(row));
  assert.ok(visibleWidthIgnoringAnsi(row) <= 14);
});

test('hint row prefers waiting, upgrade and mcp notes in that order', () => {
  const note = (options) => stripAnsi(composeHintRow({ ...rowOptions, ...options })).slice(11).trim();
  assert.equal(note({ waitingNote: 'w', upgradeStatus: 'u', mcpStatus: 'm', workingNote: 'k' }), 'w');
  assert.equal(note({ upgradeStatus: 'u', mcpStatus: 'm', workingNote: 'k' }), 'u');
  assert.equal(note({ mcpStatus: 'm', workingNote: 'k' }), 'm');
  assert.equal(note({ agentLabel: 'main' }), 'main');
});

const layoutCase = (message, width, waits = false) => steeringMessageLayout(message, width, waits, 2);

test('steering preview layout retains prefix slices at row boundaries', () => {
  const cases = [
    ['first\r\nsecond\nthird', 20, 'first', 'second', true],
    ['abcdefghij', 4, 'abcd', 'efg', true],
    ['abcd\nefgh', 4, 'abcd', 'efgh', false],
    ['one two three', 7, 'one two', 'three', false],
    ['abc \ndef', 3, 'abc', 'def', false],
    ['界海語', 3, '界', '海', true],
    ['first\n\nthird', 20, 'first', '', true],
  ];
  for (const [message, width, first, second, truncated] of cases) {
    const layout = layoutCase(message, width);
    assert.equal(layout.rowCount, 2, message);
    assert.deepEqual(layout.rows, [first, second], message);
    assert.equal(layout.truncated, truncated, message);
  }
});

test('steering banner reserves message rows and one composer gap', () => {
  for (const waiting of [false, true]) assert.equal(steeringBannerRows(['first\nsecond\nthird'], waiting, 80), waiting ? 3 : 0);
  assert.equal(steeringBannerRows([], true, 80), 0);
  assert.equal(steeringBannerRows(['first', 'second'], false, 80), 0);
  assert.equal(steeringBannerRows(['first steering message', 'second steering message'], true, 12), 5);
});

const body = (row, theme = THEME_DARK) => row.slice(theme.dim.length, row.length - RESET.length);

test('steering rows use the dotted rail without an escape hint', () => {
  const first = composeSteeringMessageRows('First steer', 80, 2, true);
  const second = composeSteeringMessageRows('Second steer', 80, 2, true);
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  assert.ok(first[0].includes('┋ First steer'));
  assert.ok(second[0].includes('┋ Second steer'));
  assert.ok(!first[0].includes('Esc to steer now'));
});

test('steering preview preserves the first two lines and hides the rest', () => {
  const rows = composeSteeringMessageRows('what is this\r\nLockfile\tfailed\nHIDDEN_TAIL', 40, 2, true);
  assert.equal(rows.length, 2);
  assert.equal(body(rows[0]), '┋ what is this');
  assert.equal(body(rows[1]), '┋ Lockfile failed…');
});

test('steering preview keeps the beginning of long paragraphs', () => {
  const rows = composeSteeringMessageRows('one two three four five six seven eight nine ten HIDDEN_END', 18, 2, true);
  assert.equal(rows.length, 2);
  assert.ok(rows[0].includes('┋ one two three'));
  assert.ok(rows[1].includes('┋ four five six…'));
  for (const row of rows) {
    assert.ok(!row.includes('HIDDEN_END'));
    assert.ok(visibleWidthIgnoringAnsi(row) <= 18);
  }
});

test('steering preview layout and painted rows agree at narrow widths', () => {
  const messages = ['', 'first\nsecond\nthird', 'alpha\tbeta', '界海語', '\x1b[2Jtail', 'abc\n\ndef', '12\r\n34\r56', '👩‍❤️‍💋‍👩'];
  for (const message of messages) {
    for (let width = 0; width <= 12; width += 1) {
      for (const waits of [false, true]) {
        const layout = steeringMessageLayout(message, width, waits, 2);
        const rows = composeSteeringMessageRows(message, width, 2, waits);
        assert.equal(rows.length, layout.rowCount, `${JSON.stringify(message)} ${width}`);
        for (const row of rows) assert.ok(visibleWidthIgnoringAnsi(row) <= width, `${JSON.stringify(message)} ${width}: ${JSON.stringify(row)}`);
      }
    }
  }
});

test('steering rows make control characters visible', () => {
  assert.equal(terminalSafe('a\x1b[2Jb'), 'a\\x1b[2Jb');
  assert.equal(terminalSafe('a​b'), 'a\\u{200b}b');
  assert.equal(terminalSafe('é'), 'é');
  const rows = composeSteeringMessageRows('x\x1b[2Jtail', 40, 2, false);
  assert.equal(stripAnsi(rows[0]), 'x\\x1b[2Jtail');
});

test('steering rows fill the banner with a gap row and drop the oldest message first', () => {
  const messages = ['first steering message', 'second steering message'];
  const rows = composeSteeringRows({ messages, waitsForBoundary: true, width: 12 });
  assert.equal(rows.length, 5);
  assert.equal(rows[4], '');
  const squeezed = composeSteeringRows({ messages, waitsForBoundary: true, width: 12, bannerRows: 3 });
  assert.equal(squeezed.length, 3);
  assert.ok(squeezed[0].includes('┋ second'));
  assert.deepEqual(composeSteeringRows({ messages: [], waitsForBoundary: true, width: 12 }), []);
  assert.deepEqual(composeSteeringRows({ messages, waitsForBoundary: false, width: 12 }), []);
});

test('input rows draw the rail and mark rows hidden above', () => {
  const input = { rows: ['hello\x1b[K', 'world\x1b[K'], hiddenAbove: 0 };
  assert.deepEqual(composeInputRows(input, 40), [`${THEME_DARK.hint}┃${RESET} hello\x1b[K`, `${THEME_DARK.hint}┃${RESET} world\x1b[K`]);
  assert.equal(composeInputRows({ ...input, hiddenAbove: 2 }, 40)[0], `${THEME_DARK.hint}┃↑${RESET}hello\x1b[K`);
  assert.equal(composeInputRows(input, 1)[0], `${THEME_DARK.hint}┃${RESET}hello\x1b[K`);
});

test('divider rows repeat the rule across the width', () => {
  assert.equal(composeDividerRow(4), `${THEME_DARK.divider}────${RESET}`);
  assert.equal(composeDividerRow(0, true), `${THEME_LIGHT.divider}${RESET}`);
});

test('menu hint rows pick the widest variant that fits', () => {
  const plain = (row) => stripAnsi(row);
  assert.equal(plain(composeSlashMenuHintRow(80)), '↑↓ navigate     enter use     esc close');
  assert.equal(plain(composeSlashMenuHintRow(34)), '↑↓ navigate  enter use  esc close');
  assert.equal(plain(composeSlashMenuHintRow(19)), '↑↓ move  enter  esc');
  assert.equal(plain(composeSlashMenuHintRow(20)), '↑↓ move  enter  esc');
  assert.equal(plain(composeSlashMenuHintRow(12)), 'enter esc');
  assert.ok(visibleWidthIgnoringAnsi(composeSlashMenuHintRow(12)) <= 12);
  assert.equal(plain(composeHelpMenuHintRow(80)), '↑↓ navigate     tab category     enter open     esc close');
  assert.equal(plain(composeHelpMenuHintRow(30)), 'tab category  enter open  esc');
  assert.equal(plain(composeHelpMenuHintRow(13)), 'tab enter esc');
  assert.equal(plain(composeHelpMenuHintRow(10)), 'tab enter ');
  assert.equal(composeHelpMenuHintRow(80, true), `${THEME_DARK.statusline}press ctrl+c again to exit${RESET}`);
});

test('inline picker budget leaves room for the transcript', () => {
  assert.equal(inlinePickerRowBudget(24), 8);
  assert.equal(inlinePickerRowBudget(40), 8);
  assert.equal(inlinePickerRowBudget(10), 1);
  assert.equal(inlinePickerRowBudget(14), 4);
  assert.equal(inlinePickerRowBudget(18), 8);
  assert.equal(inlinePickerRowBudget(16), 6);
  assert.equal(inlinePickerRowBudget(16, 2, 1), 3);
});

const menuFor = (prefix, index = 0, windowStart = 0) => ({ prefix, items: slashCompletions(prefix), index, windowStart });

test('slash menu layout windows the selection and reserves two header rows', () => {
  const layout = slashMenuLayout({ ...menuFor('/', 6, 0), terminalRows: 24 });
  assert.equal(layout.rowCount, 8);
  assert.equal(layout.selectableRows, 6);
  assert.equal(layout.showHeader, true);
  assert.equal(layout.selected, 6);
  assert.deepEqual(layout.window, { start: 1, end: 7 });
  assert.equal(slashMenuLayout({ ...menuFor('/allowlist '), terminalRows: 24 }), null);
  assert.equal(slashMenuLayout({ prefix: '/zzz', items: [], terminalRows: 24 }), null);
  assert.equal(slashMenuLayout({ ...menuFor('/'), terminalRows: 11 }).showHeader, false);
});

test('slash menu header counts the commands and the visible range', () => {
  const layout = slashMenuLayout({ ...menuFor('/', 0), terminalRows: 24 });
  const header = stripAnsi(composeSlashMenuHeaderRow('/', layout, 60));
  assert.ok(header.startsWith('Commands 70 · type to filter'));
  assert.ok(header.endsWith('1–6'));
  assert.equal(visibleWidthIgnoringAnsi(header), 59);
  const filtered = slashMenuLayout({ ...menuFor('/mo'), terminalRows: 24 });
  assert.equal(stripAnsi(composeSlashMenuHeaderRow('/mo', filtered, 60)), 'Commands 4');
  assert.equal(composeSlashMenuHeaderRow('/', layout, 0), '');
});

test('slash menu rows align descriptions and right-align the category', () => {
  const items = slashCompletions('/mo');
  const widths = slashMenuColumnWidths(items, { start: 0, end: 4 });
  assert.deepEqual(widths, { label: '/secondary-model'.length, metadata: 'Extensions'.length });
  const selected = composeSlashMenuRow(items[0], true, widths, 100);
  assert.ok(selected.startsWith(`${THEME_DARK.selectedCompletion}  /model`));
  assert.ok(selected.endsWith(RESET));
  const plain = stripAnsi(selected);
  assert.equal(plain.indexOf('choose what model'), 2 + widths.label + 3);
  assert.ok(plain.trimEnd().endsWith('Model'));
  assert.equal(visibleWidthIgnoringAnsi(selected), 99 - 'Extensions'.length + 'Model'.length);
});

test('slash menu rows drop the category when the description would be cramped', () => {
  const items = slashCompletions('/mo');
  const widths = slashMenuColumnWidths(items, { start: 0, end: 4 });
  const narrow = stripAnsi(composeSlashMenuRow(items[0], false, widths, 50));
  assert.ok(!narrow.includes('Model'));
  const bare = stripAnsi(composeSlashMenuRow(items[0], false, widths, 100, { categories: false }));
  assert.ok(!bare.trimEnd().endsWith('Model'));
  assert.equal(composeSlashMenuRow(items[0], false, widths, 0), '');
  assert.equal(composeSlashMenuRow(items[0], true, widths, 3), `${THEME_DARK.selectedCompletion}  ${RESET}`);
});

test('slash menu renders header, gap and windowed rows', () => {
  const { rows, layout } = renderSlashMenu({ menu: menuFor('/', 0), cols: 80, terminalRows: 24 });
  assert.equal(rows.length, 8);
  assert.equal(rows[1], '');
  assert.ok(stripAnsi(rows[2]).startsWith('  /help'));
  assert.equal(layout.window.end, 6);
  const compact = renderSlashMenu({ menu: menuFor('/', 0), cols: 80, terminalRows: 12 });
  assert.equal(compact.rows.length, 2);
  assert.equal(compact.layout.showHeader, false);
});

test('argument completions render without a header at the argument column', () => {
  const menu = menuFor('/permissions ', 1);
  const { rows, layout } = renderSlashMenu({ menu, cols: 40, terminalRows: 24, startCol: 14 });
  assert.equal(layout, null);
  assert.equal(rows.length, 6);
  assert.equal(rows[0], `\x1b[14G${THEME_DARK.dim}ask${RESET}${' '.repeat(Math.max(...menu.items.map((item) => item.label.length)) + 2 - 3)}`);
  assert.ok(rows[1].startsWith(`\x1b[14G${THEME_DARK.selectedCompletion}auto${RESET}`));
  assert.equal(composeArgCompletionRow(menu.items[0], false, 5, 10, { startCol: 20 }), '\x1b[20G');
});

test('help menu renders themed rows within the width', () => {
  const rows = renderHelpMenu({ cols: 60, maxRows: 20 });
  assert.equal(rows.length, 20);
  assert.ok(rows[0].startsWith(`${THEME_DARK.selectedCompletion}Commands 70${RESET}`));
  assert.equal(rows[1], '');
  assert.ok(rows[2].includes(`${THEME_DARK.dim}Keyboard shortcuts${RESET}`));
  for (const row of rows) assert.ok(visibleWidthIgnoringAnsi(row) <= 60);
  const items = renderHelpMenu({ cols: 80, maxRows: 40, category: 'general', selected: 1 });
  assert.ok(items.some((row) => row.includes(`${THEME_DARK.selectedCompletion}/status${RESET}`)));
  assert.deepEqual(renderHelpMenu({ cols: 80, maxRows: 0 }), []);
});

test('token counts compact to tenths below ten thousand', () => {
  const cases = [[0, '0'], [999, '999'], [1000, '1k'], [1099, '1k'], [1100, '1.1k'], [4300, '4.3k'], [9999, '9.9k'], [10000, '10k'], [123456, '123k']];
  for (const [tokens, expected] of cases) assert.equal(formatTokenCountCompact(tokens), expected, String(tokens));
});

test('elapsed time rolls over into minutes and hours', () => {
  assert.equal(formatElapsed(5), '5s');
  assert.equal(formatElapsed(1080), '18m0s');
  assert.equal(formatElapsed(3663), '1h1m3s');
});

test('turn labels follow the activity status contract', () => {
  assert.equal(buildTurnLabel({ active: true }, 0), '• Thinking');
  assert.equal(buildTurnLabel({ active: true, tokenProgress: { input: 10 } }, 0), '• Thinking (↑10 ↓0)');
  assert.equal(buildTurnLabel({ active: true, tokenProgress: { input: 10, output: 20 } }, 0), '• Thinking (↑10 ↓20)');
  assert.equal(buildTurnLabel({ active: true, turnStartedMs: 1000 }, 6500), '• Thinking (5s)');
  assert.equal(buildTurnLabel({ active: true, turnStartedMs: 1000 }, 1000 + 1080 * 1000), '• Thinking (18m0s)');
  assert.equal(buildTurnLabel({ active: true, turnStartedMs: 1000 }, 1000 + 3663 * 1000), '• Thinking (1h1m3s)');
  assert.equal(buildTurnLabel({ phase: 'running', turnStartedMs: 1000, tokenProgress: { input: 174, output: 4300 } }, 1000 + 1220000), '• Running (20m20s) (↑174 ↓4.3k)');
  assert.equal(buildTurnLabel({ phase: 'generating', turnStartedMs: 1000, tokenProgress: { input: 10, output: 10000 } }, 1000 + 6194000), '• Generating (1h43m14s) (↑10 ↓10k)');
  assert.equal(buildTurnLabel({ phase: 'running', turnStartedMs: 1000, tokenProgress: { input: 100, output: 20 } }, 4000), '• Running (3s) (↑100 ↓20)');
  assert.equal(buildTurnLabel({ active: true, lastActivityKind: 'read' }, 0), null);
});

test('a waiting turn freezes its clock and keeps the marker visible', () => {
  const stream = { phase: 'waiting_for_subagent', turnStartedMs: 1000, waitingSinceMs: 31000, tokenProgress: { input: 32, output: 253 } };
  assert.equal(buildTurnLabel(stream, 90000), '• Running (30s) (↑32 ↓253)');
  assert.equal(activityBlinkVisible(stream, 90000), true);
});

test('the marker blinks every half second from the turn start', () => {
  const stream = { turnStartedMs: 1000 };
  assert.equal(activityBlinkVisible(stream, 1000), true);
  assert.equal(activityBlinkVisible(stream, 1499), true);
  assert.equal(activityBlinkVisible(stream, 1500), false);
  assert.equal(activityBlinkVisible(stream, 2000), true);
  assert.equal(activityBlinkVisible(stream, 500), null);
  assert.equal(activityBlinkVisible({}, 2000), null);
});

test('progress and completed labels describe tool activity and tokens', () => {
  assert.equal(buildProgressLabel({ active: false }), null);
  assert.equal(buildProgressLabel({ active: true }), 'thinking');
  const stream = { active: true, lastActivityKind: 'read', readCount: 1, commandCount: 2, tokenProgress: { input: 5, output: 6 } };
  assert.equal(buildProgressLabel(stream), 'reading | 1 file read, 2 commands started (↑5 ↓6)');
  assert.equal(buildCompletedTurnLabel({}), '  ');
  assert.equal(buildCompletedTurnLabel({ tokenProgress: { input: 100, output: 20 } }), '  (↑100 ↓20)');
});

test('compaction labels share the turn clock format', () => {
  assert.equal(buildCompactionLabel({ phase: 'running', startedAtMs: 1000 }, 4000), '• Compacting (3s)');
  assert.equal(buildCompactionLabel({ phase: 'preparing', startedAtMs: 1000 }, 1000), '• Preparing compaction (0s)');
  assert.equal(buildCompactionLabel({ phase: 'stopping', startedAtMs: 1000 }, 2000), '• Stopping compaction (1s)');
});

test('thinking blink keeps the counter bright and dims only the token suffix', () => {
  const painted = paintActivityLabel('• Thinking (5s) (↑10 ↓20)', true);
  assert.equal(painted, `${THEME_DARK.permissionAuto}•${RESET}${THEME_DARK.permissionAuto} Thinking (5s)${THEME_DARK.dim} (↑10 ↓20)${RESET}`);
  assert.ok(!paintActivityLabel('• Thinking (5s)', true).includes(THEME_DARK.dim));
  assert.ok(paintActivityLabel('• Thinking', false).startsWith(' '));
  assert.equal(paintActivityLabel('Compaction failed.', true), `${THEME_DARK.dim}Compaction failed.${RESET}`);
});

test('activity rows pick the turn label before the progress label', () => {
  assert.equal(renderActivity({ stream: { active: true, turnStartedMs: 1000 }, nowMs: 6000 }), paintActivityLabel('• Thinking (5s)', true));
  assert.equal(renderActivity({ stream: { active: true, lastActivityKind: 'edit', editCount: 2 }, nowMs: 0 }), paintActivityLabel('editing | 2 files edited', true));
  assert.equal(renderActivity({ stream: { active: false, lastActivityKind: 'edit' }, nowMs: 0 }), null);
});

test('build labels carry the channel and revision', () => {
  assert.equal(buildLabel({ version: '0.0.4', revision: 'abcdef123456' }), 'v0.0.4');
  assert.equal(buildLabel({ channel: 'dev', version: '0.0.5', revision: 'abcdef123456' }), `v0.0.5-abcdef1 ${THEME_DARK.hint}[dev]${THEME_DARK.dim}`);
  assert.equal(buildLabel({ channel: 'dev', version: '0.0.5', revision: 'unknown' }), `v0.0.5 ${THEME_DARK.hint}[dev]${THEME_DARK.dim}`);
});

test('welcome message keeps only the app name bright', () => {
  assert.equal(welcomeMessage({ version: '0.0.4' }), `${THEME_DARK.subtitle}gm${RESET}${THEME_DARK.dim} v0.0.4 · Run /help for commands${RESET}\n\n`);
  assert.ok(welcomeMessage({ version: '1', light: true }).startsWith(`${THEME_LIGHT.subtitle}gm`));
});

test('themes carry the gmfx palette', () => {
  assert.equal(THEME_DARK.divider, '\x1b[38;5;240m');
  assert.equal(THEME_DARK.approvalButtonActive, '\x1b[48;5;255m\x1b[38;5;235m\x1b[1m');
  assert.equal(THEME_LIGHT.approvalButtonInactive, '\x1b[48;5;251m\x1b[38;5;237m');
  assert.equal(themeFor(true), THEME_LIGHT);
  assert.equal(themeFor(false), THEME_DARK);
});

test('footer renders the status line and hint row from plain options', () => {
  const footer = renderFooter({ cols: 80, model: 'anthropic/claude-opus-4.8', effort: 'low', modelSupportsEffort: true, mode: 'auto', usage: { used: 43000, total: 1000000 }, cwd: '/tmp/fx', gitBranch: 'main' });
  assert.equal(footer.statusLine, `${AUTO} · opus 4.8 · low · 43k/1000k 4% · /tmp/fx (main)`);
  assert.equal(footer.hintRow, `${THEME_DARK.statusline}${footer.statusLine}${RESET}`);
  assert.deepEqual(footer.rows, [footer.hintRow]);
});

test('footer derives the context total from a percentage', () => {
  const footer = renderFooter({ cols: 80, model: 'openai/gpt-5', usage: { used: 50000 }, contextPercent: 25 });
  assert.equal(footer.statusLine, 'ask · gpt-5 · 50k/200k 25%');
});

test('footer reads exit and interrupt gestures from the editor state', () => {
  const editor = createEditor({ cols: 80 });
  editor.feed('\x03', 1000);
  const footer = renderFooter({ cols: 80, model: 'openai/gpt-5', editorState: editor.state(1000) });
  assert.equal(stripAnsi(footer.hintRow), 'press ctrl+c again to exit');
});

test('prompt renders the input frame with the cursor below the steering banner', () => {
  const editor = createEditor({ cols: 40 });
  editor.feed('hello');
  const prompt = renderPrompt({ cols: 40, input: editor.render({ cols: 40 }), steering: { messages: ['later'], waitsForBoundary: true } });
  assert.equal(prompt.bannerRows, 2);
  assert.equal(prompt.inputRows, 1);
  assert.equal(prompt.menuRows, 0);
  assert.equal(prompt.cursorRow, 2);
  assert.equal(prompt.cursorCol, 8);
  assert.equal(stripAnsi(prompt.rows[0]), '┋ later');
  assert.equal(prompt.rows[1], '');
  assert.equal(stripAnsi(prompt.rows[2]), '┃ hello');
});

test('frame brackets the slash menu with dividers above the hint row', () => {
  const editor = createEditor({ cols: 60 });
  editor.feed('/mo');
  const frame = renderFrame({ cols: 60, rows: 24, model: 'openai/gpt-5', input: editor.render({ cols: 60 }), editorState: editor.state() });
  const plain = frame.rows.map(stripAnsi);
  assert.equal(plain[0], '┃ /mo');
  assert.equal(plain[1], '─'.repeat(60));
  assert.ok(plain[2].startsWith('Commands 4'));
  assert.equal(plain[3], '');
  assert.ok(plain[4].startsWith('  /model'));
  assert.equal(plain.at(-2), '─'.repeat(60));
  assert.equal(plain.at(-1), '↑↓ navigate     enter use     esc close');
  assert.equal(frame.rowCount, frame.rows.length);
  assert.equal(frame.cursorRow, 0);
  assert.equal(frame.cursorCol, 6);
  assert.equal(frame.statusLine, 'ask · gpt-5');
});

test('frame shows the help menu and its hint row when asked', () => {
  const editor = createEditor({ cols: 60 });
  const frame = renderFrame({ cols: 60, rows: 30, model: 'openai/gpt-5', input: editor.render({ cols: 60 }), menu: { kind: 'help', category: 'general' } });
  const plain = frame.rows.map(stripAnsi);
  assert.ok(plain.some((row) => row.startsWith('  /help')));
  assert.equal(plain.at(-1), '↑↓ navigate     tab category     enter open     esc close');
});

test('frame without a menu is the input rows followed by the hint row', () => {
  const editor = createEditor({ cols: 40 });
  editor.feed('hi');
  const frame = renderFrame({ cols: 40, model: 'openai/gpt-5', input: editor.render({ cols: 40 }), workingNote: 'working' });
  assert.equal(frame.rows.length, 2);
  assert.equal(frame.rows[1], `${THEME_DARK.statusline}ask · gpt-5${RESET}\x1b[34G${THEME_DARK.dim}working${RESET}`);
});

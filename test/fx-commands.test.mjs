import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES,
  COMMANDS,
  KEYBOARD_SHORTCUTS,
  argCompletionAnchor,
  categoryLabel,
  completeCommand,
  filterMatches,
  firstSlashCompletion,
  fuzzyMatch,
  helpCatalog,
  helpCategoryCount,
  helpRows,
  helpText,
  lookupCommand,
  matchedCompletionCommand,
  matchedSlashPrefix,
  parseCommand,
  rankMatches,
  renderSlashHelp,
  renderSlashWelcome,
  resolveSubmission,
  slashCompletionCount,
  slashCompletionHasArgs,
  slashCompletionPrefix,
  slashCompletions,
  unsupportedNotice,
} from '../web/fx-commands.js';

const name = (text) => ({ text, kind: 'name' });
const text = (value) => ({ text: value, kind: 'text' });
const nth = (prefix, index) => slashCompletions(prefix)[index]?.text ?? null;
const label = (prefix, index) => slashCompletions(prefix)[index]?.label ?? null;
const texts = (prefix) => slashCompletions(prefix).map((entry) => entry.text);
const byName = (token) => COMMANDS.find((command) => command.command === token);

test('slash completion matches prefix and aliases', () => {
  assert.equal(firstSlashCompletion('/he'), '/help');
  assert.equal(firstSlashCompletion('/cl'), '/clear');
  assert.equal(firstSlashCompletion('/res'), '/reset');
  assert.equal(firstSlashCompletion('/help'), null);
  assert.equal(firstSlashCompletion('hello'), null);
  assert.equal(firstSlashCompletion(''), null);
});

test('slash completion ranks exact, prefix and substring command matches', () => {
  assert.equal(nth('/mo', 0), '/model');
  assert.equal(slashCompletionCount('/mo'), 4);
  assert.deepEqual(texts('/mo'), ['/model', '/memory', '/secondary-model', '/mcp-config']);
  assert.equal(nth('/name', 0), '/rename');
  assert.equal(slashCompletions('/name')[0].category, 'session');
  assert.equal(slashCompletionCount('/missing'), 0);
  assert.equal(nth('/missing', 0), null);
  assert.equal(nth('/model', 0), '/model');
  assert.equal(slashCompletions('/model')[0].description, 'choose what model and reasoning effort to use');
});

test('slash completion exposes interactive resume', () => {
  assert.equal(nth('/resume', 0), '/resume');
});

test('top-level slash completion metadata is complete', () => {
  for (const command of COMMANDS) {
    assert.ok(command.description.length > 0, command.command);
    assert.ok(CATEGORIES.includes(command.category), command.command);
    assert.ok(command.help.length > 0, command.command);
    assert.equal(typeof command.supported, 'boolean');
    if (!command.supported) assert.ok(command.unsupportedReason.length > 0, command.command);
  }
});

test('slash completion categories follow canonical entries', () => {
  assert.equal(slashCompletions('/he')[0].category, 'general');
  assert.equal(slashCompletions('/us')[0].category, 'account');
  assert.equal(categoryLabel('general'), 'General');
  assert.equal(slashCompletions('/permissions ')[0].category, null);
});

test('help catalog groups visible commands and searches all command metadata', () => {
  assert.equal(helpCatalog().length, 70);
  assert.equal(helpCatalog()[0].command, '/help');
  assert.equal(helpCategoryCount('general'), 4);
  assert.equal(helpCatalog({ query: 'appearance' }).length, 8);
  assert.equal(helpCatalog({ query: 'clipboard' })[0].command, '/paste');
});

test('help catalog filters follow the query floor', () => {
  assert.equal(helpCatalog({ query: 'no command can match this query' }).length, 0);
  assert.ok(helpCatalog({ category: 'session' }).every((command) => command.category === 'session'));
  assert.ok(helpCatalog({ supportedOnly: true }).every((command) => command.supported));
});

test('completion command matcher returns primary or alias', () => {
  const help = byName('/help');
  assert.equal(matchedCompletionCommand(help, '/'), '/help');
  assert.equal(matchedCompletionCommand(help, '/he'), '/help');
  assert.equal(matchedCompletionCommand(help, '/cl'), null);
});

test('rendered slash summaries include aliases and welcome entries', () => {
  assert.ok(renderSlashHelp().includes('/image <path> (/img)'));
  assert.ok(renderSlashWelcome().includes('/exit'));
});

test('rendered slash welcome excludes non-welcome help entries', () => {
  const welcome = renderSlashWelcome();
  for (const absent of ['/image', '/clear', '/background', '/pr', '/issue']) assert.ok(!welcome.includes(absent), absent);
  for (const present of ['/help', '/new', '/status', '/permissions', '/allowlist', '/exit']) assert.ok(welcome.includes(present), present);
});

test('interactive model command has no plural spelling', () => {
  assert.ok(lookupCommand('/model'));
  assert.equal(lookupCommand('/models'), null);
});

test('default slash registry resolves primary commands and aliases', () => {
  assert.equal(lookupCommand('/img').handler, 'image');
  assert.equal(lookupCommand('/exit\t').handler, 'quit');
  assert.equal(matchedSlashPrefix('/model\tmodel-id', byName('/model')), '/model');
  assert.equal(matchedSlashPrefix('/model\nmodel-id', byName('/model')), null);
});

test('slash specs keep unique commands and aliases', () => {
  const tokens = COMMANDS.flatMap((command) => [command.command, ...command.aliases]);
  assert.equal(new Set(tokens).size, tokens.length);
});

test('slash prefix matcher accepts tab boundary and rejects newline boundary', () => {
  assert.equal(matchedSlashPrefix('/image\tshot.png', byName('/image')), '/image');
  assert.equal(matchedSlashPrefix('/image\nshot.png', byName('/image')), null);
});

test('slash completion prefix normalizes leading whitespace and preserves argument queries', () => {
  assert.equal(slashCompletionPrefix('\n   /he'), '/he');
  assert.equal(slashCompletionPrefix('/resume-helper'), '/resume-helper');
  assert.equal(slashCompletionPrefix('/not-a-command '), '/not-a-command ');
});

test('slash completion prefix yields to no-argument command submission', () => {
  assert.equal(slashCompletionPrefix('/resume'), '/resume');
  assert.equal(slashCompletionPrefix('/resume '), null);
  assert.equal(slashCompletionPrefix('\n\t/resume\nignored'), null);
  assert.equal(slashCompletionPrefix('/exit\t'), null);
});

test('slash completions include allowlist staged arguments', () => {
  assert.equal(slashCompletionCount('/allowlist '), 6);
  assert.deepEqual(texts('/allowlist '), ['/allowlist view', '/allowlist add', '/allowlist remove', '/allowlist reset', '/allowlist workspace', '/allowlist global']);
  assert.deepEqual(texts('/allowlist a'), ['/allowlist add']);
  assert.deepEqual(texts('/allowlist v'), ['/allowlist view']);
  assert.deepEqual(texts('/allowlist re'), ['/allowlist remove', '/allowlist reset']);
  assert.equal(slashCompletionCount('/allowlist nope '), 0);
  assert.deepEqual(texts('/allowlist add '), ['/allowlist add command', '/allowlist add tool', '/allowlist add url', '/allowlist add web-fetch-domain']);
  assert.deepEqual(texts('/allowlist add u'), ['/allowlist add url']);
  assert.equal(nth('/allowlist add tool ', 0), '/allowlist add tool read_file');
  assert.deepEqual(texts('/allowlist add tool write'), ['/allowlist add tool write_file']);
  assert.deepEqual(texts('/allowlist remove '), ['/allowlist remove command', '/allowlist remove tool', '/allowlist remove url', '/allowlist remove web-fetch-domain']);
  assert.equal(nth('/allowlist remove tool ', 0), '/allowlist remove tool read_file');
  assert.deepEqual(texts('/allowlist remove tool skill'), ['/allowlist remove tool skill']);
  assert.deepEqual(texts('/allowlist reset '), ['/allowlist reset commands', '/allowlist reset tools', '/allowlist reset urls', '/allowlist reset web-fetch-domains', '/allowlist reset all']);
  assert.deepEqual(texts('/allowlist reset c'), ['/allowlist reset commands']);
  assert.deepEqual(texts('/allowlist view '), ['/allowlist view effective', '/allowlist view workspace', '/allowlist view global']);
  assert.deepEqual(texts('/allowlist global '), ['/allowlist global add', '/allowlist global remove', '/allowlist global reset']);
  assert.equal(slashCompletionCount('/allowlist global add '), 4);
  assert.equal(nth('/allowlist global add ', 0), '/allowlist global add command');
  assert.equal(nth('/allowlist global add tool ', 0), '/allowlist global add tool read_file');
  assert.equal(slashCompletionCount('/allowlist workspace reset '), 5);
  assert.equal(nth('/allowlist workspace reset ', 4), '/allowlist workspace reset all');
});

test('allowlist tool completions agree across add, remove and scopes', () => {
  const tools = slashCompletions('/allowlist add tool ').length;
  assert.ok(tools > 3);
  assert.equal(slashCompletionCount('/allowlist remove tool '), tools);
  assert.equal(slashCompletionCount('/allowlist global add tool '), tools);
});

test('slash completions include FetchURL allowlist domain forms', () => {
  assert.equal(nth('/allowlist add web-', 0), '/allowlist add web-fetch-domain');
  assert.equal(label('/allowlist add web-', 0), 'web-fetch-domain');
  assert.ok(slashCompletionHasArgs('/allowlist add web-fetch-domain'));
  assert.equal(nth('/allowlist remove web-', 0), '/allowlist remove web-fetch-domain');
  assert.equal(label('/allowlist remove web-', 0), 'web-fetch-domain');
  assert.ok(slashCompletionHasArgs('/allowlist remove web-fetch-domain'));
  assert.equal(nth('/allowlist reset web-', 0), '/allowlist reset web-fetch-domains');
  assert.equal(label('/allowlist reset web-', 0), 'web-fetch-domains');
  assert.ok(!slashCompletionHasArgs('/allowlist reset web-fetch-domains'));
});

test('allowlist staged completions with more arguments append space on tab', () => {
  for (const text of ['/allowlist add', '/allowlist remove', '/allowlist reset', '/allowlist add command', '/allowlist remove url', '/allowlist global', '/allowlist global add', '/allowlist workspace remove tool', '/allowlist view']) {
    assert.ok(slashCompletionHasArgs(text), text);
  }
  assert.ok(!slashCompletionHasArgs('/allowlist view global'));
  assert.ok(!slashCompletionHasArgs('/allowlist reset all'));
});

test('workspace completions expose actions and keep path actions open', () => {
  assert.equal(slashCompletionCount('/add-dir '), 4);
  assert.equal(nth('/add-dir ', 0), '/add-dir list');
  assert.equal(nth('/add-dir a', 0), '/add-dir add');
  assert.equal(label('/add-dir a', 0), 'add');
  assert.ok(slashCompletionHasArgs('/add-dir add'));
  assert.ok(slashCompletionHasArgs('/add-dir remove'));
  assert.ok(!slashCompletionHasArgs('/add-dir clear'));
});

test('slash completions include sound controls', () => {
  assert.deepEqual(texts('/sound '), ['/sound on', '/sound off', '/sound max']);
  assert.equal(slashCompletionCount('/sound of'), 1);
  assert.equal(label('/sound of', 0), 'off');
  assert.equal(slashCompletionCount('/sound ma'), 1);
  assert.equal(label('/sound ma', 0), 'max');
  assert.equal(argCompletionAnchor('/sound '), '/sound '.length);
});

test('slash completions list permission modes and rule management', () => {
  assert.deepEqual(texts('/permissions '), ['/permissions ask', '/permissions auto', '/permissions remember', '/permissions revoke', '/permissions full-access', '/permissions reset']);
  assert.equal(slashCompletionCount('/permissions a'), 2);
  assert.deepEqual(texts('/permissions as'), ['/permissions ask']);
  assert.deepEqual(texts('/permissions au'), ['/permissions auto']);
  assert.deepEqual(texts('/permissions f'), ['/permissions full-access']);
  assert.deepEqual(texts('/permissions r'), ['/permissions remember', '/permissions revoke', '/permissions reset']);
  assert.equal(slashCompletionCount('/permissions x'), 0);
});

test('slash completion labels strip argument prefixes', () => {
  assert.deepEqual(['ask', 'auto', 'remember', 'revoke', 'full-access', 'reset'], [0, 1, 2, 3, 4, 5].map((index) => label('/permissions ', index)));
  assert.equal(label('/allowlist ', 0), 'view');
  assert.equal(label('/allowlist ', 1), 'add');
  assert.equal(label('/allowlist add ', 0), 'command');
  assert.equal(label('/allowlist add tool write', 0), 'write_file');
  assert.equal(label('/allowlist remove u', 0), 'url');
  assert.equal(label('/allowlist remove tool ', 0), 'read_file');
  assert.equal(label('/allowlist reset c', 0), 'commands');
  assert.equal(label('/he', 0), '/help');
});

test('slash completion descriptions follow completion matches', () => {
  const description = (prefix) => slashCompletions(prefix)[0].description;
  assert.equal(nth('/cl', 0), '/close');
  assert.equal(description('/mo'), 'choose what model and reasoning effort to use');
  assert.equal(description('/cl'), 'close the gm instance on screen');
  assert.equal(description('/un'), 'undo the latest tracked file operation, or withdraw the last count prompts');
  assert.equal(description('/fee'), 'open the gm feedback form');
  assert.equal(description('/tr'), 'copy a private diagnostic trace');
  assert.equal(description('/comp'), 'summarize context into a fresh window');
  assert.equal(description('/fa'), 'toggle Fast mode when supported');
});

test('slash completion aliases participate in ranked order', () => {
  assert.equal(firstSlashCompletion('/ba'), '/balance');
  assert.deepEqual(texts('/ba'), ['/balance', '/bashes', '/feedback', '/subagent-model', '/branch']);
  assert.equal(firstSlashCompletion('/bal'), '/balance');
});

test('completeCommand is the ranked completion list', () => {
  assert.deepEqual(completeCommand('/mo'), slashCompletions('/mo'));
});

test('parseCommand splits the token from its arguments', () => {
  assert.deepEqual(parseCommand('/model  gpt-5 high '), { name: '/model', token: '/model', args: 'gpt-5 high', command: byName('/model') });
  assert.equal(parseCommand('/clear').name, '/new');
  assert.equal(parseCommand('/clear').token, '/clear');
  assert.equal(parseCommand('hello'), null);
  assert.equal(parseCommand('exit').name, '/exit');
  assert.equal(parseCommand('/nope now').command, null);
});

test('resolveSubmission separates commands, unknown commands and prompts', () => {
  assert.equal(resolveSubmission('/help').kind, 'command');
  assert.equal(resolveSubmission('/zzz').kind, 'unknown-command');
  assert.equal(resolveSubmission('/tmp/foo').kind, 'prompt');
  assert.equal(resolveSubmission('write a poem').kind, 'prompt');
  assert.equal(resolveSubmission('/mo').name, '/model');
  assert.equal(resolveSubmission('/zzz', { pickerDismissed: true }).kind, 'prompt');
  assert.equal(resolveSubmission('exit').name, '/exit');
});

test('unsupported commands explain themselves', () => {
  const unsupported = COMMANDS.filter((command) => !command.supported);
  assert.ok(unsupported.length > 0);
  assert.ok(unsupportedNotice(unsupported[0]).startsWith(`${unsupported[0].command} is not available in the browser terminal: `));
});

test('help text lists every command with its description', () => {
  const body = helpText({ cols: 100 });
  for (const command of COMMANDS) assert.ok(body.includes(command.command), command.command);
  assert.ok(body.startsWith('Commands 70  [All]  General'));
  assert.ok(body.includes('Keyboard shortcuts'));
  for (const shortcut of KEYBOARD_SHORTCUTS) assert.ok(body.includes(shortcut.keys), shortcut.keys);
});

test('help rows shrink the category header to fit narrow widths', () => {
  const header = (cols) => helpRows({ cols, maxRows: 5 })[0].map((segment) => segment.text).join('');
  assert.ok(header(24).length <= 24);
  assert.ok(header(40).includes('…'));
  assert.equal(header(60).startsWith('Commands 70  [All]'), true);
  assert.deepEqual(helpRows({ cols: 0 }), []);
  assert.equal(helpRows({ cols: 40, query: 'zzzzzz', maxRows: 4 }).at(-1)[0].text, 'No commands found.');
});

test('help category counts sum to the catalog', () => {
  const total = CATEGORIES.reduce((sum, category) => sum + helpCategoryCount(category), 0);
  assert.equal(total, 70);
});

test('whole queries rank exact, then prefix, then substring', () => {
  const id = [name('anthropic/claude-sonnet-4.5')];
  assert.deepEqual(fuzzyMatch('Anthropic/Claude-Sonnet-4.5', id), { tier: 'exact', field: 0 });
  assert.deepEqual(fuzzyMatch('  anthropic/cl ', id), { tier: 'prefix', field: 0 });
  assert.deepEqual(fuzzyMatch('claude-sonnet', id), { tier: 'substring', field: 0 });
  assert.deepEqual(fuzzyMatch(' \t', id), { tier: 'exact', field: 0 });
  assert.deepEqual(fuzzyMatch('fix renderer', [text('fix renderer')]), { tier: 'substring', field: 0 });
  assert.deepEqual(fuzzyMatch('rel', [text('release'), name('release-notes')]), { tier: 'prefix', field: 1 });
  assert.deepEqual(fuzzyMatch('notes', [text('notes'), name('release-notes')]), { tier: 'substring', field: 0 });
});

test('words match across punctuation in names and as typed in text', () => {
  const id = [name('anthropic/claude-sonnet-4.5')];
  assert.deepEqual(fuzzyMatch('anthropic sonnet', id), { tier: 'words', field: 0 });
  assert.deepEqual(fuzzyMatch('sonnet45', id), { tier: 'words', field: 0 });
  assert.deepEqual(fuzzyMatch('fxcommit', [name('fx-commit')]), { tier: 'words', field: 0 });
  assert.deepEqual(fuzzyMatch('z.ai glm', [name('zai/glm-4.7')]), { tier: 'words', field: 0 });
  assert.equal(fuzzyMatch('fxcommit', [text('fx-commit')]), null);
  assert.deepEqual(fuzzyMatch('renderer fix', [text('Fix the renderer')]), { tier: 'words', field: 0 });
  assert.deepEqual(fuzzyMatch('commit land', [name('fx-commit'), text('land a change')]), { tier: 'words', field: 0 });
  assert.equal(fuzzyMatch('commit nowhere', [name('fx-commit'), text('land a change')]), null);
});

test('fuzzy letters start at a field word and never match text', () => {
  assert.deepEqual(fuzzyMatch('cs45', [name('anthropic/claude-sonnet-4.5')]), { tier: 'fuzzy', field: 0 });
  assert.deepEqual(fuzzyMatch('sonet 4.6', [name('anthropic/claude-sonnet-4.6')]), { tier: 'fuzzy', field: 0 });
  assert.deepEqual(fuzzyMatch('zbp', [name('zig-best-practices')]), { tier: 'fuzzy', field: 0 });
  assert.deepEqual(fuzzyMatch('/mdl', [name('/model')]), { tier: 'fuzzy', field: 0 });
  assert.deepEqual(fuzzyMatch('go', [name('gpt-4o')]), { tier: 'fuzzy', field: 0 });
  assert.equal(fuzzyMatch('pg', [name('gpt-4o')]), null);
  assert.deepEqual(fuzzyMatch('omi', [name('acme/gpt4omni')]), { tier: 'fuzzy', field: 0 });
  assert.equal(fuzzyMatch('mi', [name('acme/gpt4omni')]), null);
  assert.deepEqual(fuzzyMatch('pt4', [name('gpt-4o')]), { tier: 'words', field: 0 });
  assert.equal(fuzzyMatch('zbp', [text('zig-best-practices')]), null);
  assert.deepEqual(fuzzyMatch('zig bp', [name('zig-best-practices')]), { tier: 'fuzzy', field: 0 });
});

test('a query of only punctuation matches only as typed', () => {
  assert.deepEqual(fuzzyMatch('/', [name('/model')]), { tier: 'prefix', field: 0 });
  assert.equal(fuzzyMatch('-', [name('model')]), null);
  assert.equal(fuzzyMatch('- /', [text('x'), name('y')]), null);
  assert.equal(fuzzyMatch('//', [name('/help')]), null);
  assert.deepEqual(fuzzyMatch('--', [name('x'), text('use -- to stop')]), { tier: 'substring', field: 1 });
  assert.deepEqual(fuzzyMatch('a -', [name('a')]), { tier: 'words', field: 0 });
});

test('non-ASCII characters are word characters compared whole', () => {
  assert.deepEqual(fuzzyMatch('réglages café', [text('café et réglages')]), { tier: 'words', field: 0 });
  assert.deepEqual(fuzzyMatch('cafe2', [name('Cafe-2')]), { tier: 'words', field: 0 });
  assert.equal(fuzzyMatch('CAFÉ', [name('café')]), null);
  assert.deepEqual(fuzzyMatch('AFÉ', [name('cAfÉ')]), { tier: 'substring', field: 0 });
  assert.deepEqual(fuzzyMatch('fz', [name('c-faz')]), { tier: 'fuzzy', field: 0 });
  assert.equal(fuzzyMatch('fz', [name('cÉfaz')]), null);
});

test('the character filter keeps every field that can match', () => {
  assert.deepEqual(fuzzyMatch('4.5', [name('sonnet-4.5')]), { tier: 'substring', field: 0 });
  const many = Array.from({ length: 12 }, () => name('zzz'));
  many[11] = name('needle-here');
  assert.deepEqual(fuzzyMatch('needle', many), { tier: 'prefix', field: 11 });
  assert.deepEqual(fuzzyMatch('nh', many), { tier: 'fuzzy', field: 11 });
});

test('rankings list matches by tier, then field, then base order', () => {
  const items = [
    [name('zig-best-practices'), text('zig code')],
    [name('zig'), text('compiler')],
    [name('ziggy'), text('zig zag')],
    [name('other'), text('zig')],
    [name('unrelated'), text('none')],
    [name('zag-ig'), text('x')],
  ];
  const ranked = rankMatches(items.length, (position) => fuzzyMatch('zig', items[position]));
  assert.deepEqual(ranked.map((entry) => entry.position), [1, 0, 2, 3, 5]);
});

test('filters keep as-typed matches when any exist and otherwise fall back', () => {
  const items = [
    [name('Save the workspace A transcript.'), text('/tmp/3b0sh/workspace-a')],
    [name('Save the workspace B transcript.'), text('/tmp/x/workspace-b')],
    [name('Unrelated'), text('/tmp/y')],
  ];
  const kept = (query) => filterMatches(items.length, (position) => fuzzyMatch(query, items[position]));
  assert.deepEqual(kept('workspace B'), [1]);
  assert.deepEqual(kept('wrkspc trnscrpt'), [0, 1]);
  assert.deepEqual(kept('zzz'), []);
});

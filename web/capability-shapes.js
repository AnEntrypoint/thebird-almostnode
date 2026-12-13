const LINES = [
  ['Browser (thebird_browser): tabs lists the tabs, and owned marks the ones this agent opened; open opens a background tab, reused when this agent already opened that url', 'thebird_browser', { action: 'open', url: 'https://example.com/' }],
  ['Browser: read a tab by title or url (a substring); every page action takes target (a targetId from tabs) or match', 'thebird_browser', { action: 'read', match: { title: 'Marrow' } }],
  ['Browser: type replaces a field and checks it reads back; click presses an element', 'thebird_browser', { action: 'type', match: { url: 'example.com' }, selector: '#q', text: 'hello' }],
  ['Browser: submit confirms by navigation, or by a JavaScript expression that becomes true; pass confirm for an in-page form', 'thebird_browser', { action: 'submit', match: { url: 'example.com' }, selector: 'form', confirm: "document.querySelector('.sent') !== null" }],
  ['Browser: close one tab, or every tab this agent opened (no tab is left behind)', 'thebird_browser', { action: 'close', target: 'owned' }],
  ['Events: wire a repeating follow-up (every 30s, 10m or 2h), a daily one (daily HH:MM, local time), or one that fires on an event source', 'events_on', { source: 'timer', every: '10m', action: { type: 'prompt', prompt: 'check tab X again and follow up' } }],
  ['Events: list the subscriptions with their fire counts, and cancel one by id', 'events_off', { id: 'ev-example' }],
  ['Events: the built-in sources are timer, idle, turn-end, tool-failure, rate-limit, model-change and subagent-done; an action is prompt, run_code or notify', 'events_on', { source: 'idle', after: '5m', action: { type: 'notify', message: 'no activity for five minutes' } }],
  ['Schedules: a one-line repeating prompt (every 30s, 10m or 2h)', 'schedule_add', { every: '10m', prompt: 'check the build' }],
  ['Features: a feature card on the page. Register, update, remove, list and clear go through the feature command, with one JSON argument', 'feature', { version: 1, op: 'register', id: 'build-status', spec: { title: 'Build', description: 'Last build', status: 'working', body: [{ type: 'p', text: 'running' }] }, source: 'agent' }],
  ['Features: change a card by its id; the patch holds the fields to change', 'feature', { version: 1, op: 'update', id: 'build-status', patch: { status: 'done' } }],
  ['Servers: publish a folder of static files at sites/<id>/ and get its url; a registered server is removed with thebird_unregister', 'thebird_register', { id: 'notes', title: 'Notes', description: 'Static notes page', dir: '/workspace/notes' }],
  ['Craft apps: open answers at once with the load state; wait follows the load until the app is running; commands, execute, inspect and render drive it', 'thebird_craft', { action: 'open', app: 'wordcraft' }],
  ['Craft apps: wait up to seconds for the load and the app to start, then call it again while phase is loading', 'thebird_craft', { action: 'wait', app: 'wordcraft', seconds: 30 }],
  ['Craft apps: run a command of the open app; find ids with commands and a filter', 'thebird_craft', { action: 'execute', app: 'wordcraft', id: 'file.new', params: {} }],
  ['Layout: place a panel or card on the 24 by 24 grid; get shows the tiles and any overlap', 'thebird_layout', { action: 'place', id: 'panel:notes', x: 0, y: 0, w: 12, h: 12 }],
  ['Desktop windows: list the interfaces the page registered, and open, focus or close one by id', 'thebird_desktop', { action: 'open', id: 'term:primary' }],
];

const line = ([prose, tool, input]) => `- ${prose}. Call: ${tool}(${JSON.stringify(input)})`;

export const CAPABILITY_EXAMPLES = Object.freeze(LINES.map(([, tool, input]) => Object.freeze({ tool, input })));

export const CAPABILITY_SHAPES = ['# Capability shapes', '', 'Each call below is the shape that works; use it as written, and check a result before you repeat a call. A tool that answers an error names the field that was wrong.', '', ...LINES.map(line)].join('\n');

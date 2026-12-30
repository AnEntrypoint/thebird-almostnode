export const SHORTCUTS = [
  { match: /^KeyT$/, keys: 'Alt+Shift+T', does: 'new terminal', action: 'open' },
  { match: /^KeyW$/, keys: 'Alt+Shift+W', does: 'close terminal', action: 'close' },
  { match: /^BracketLeft$/, keys: 'Alt+Shift+[', does: 'previous terminal', action: 'previous' },
  { match: /^BracketRight$/, keys: 'Alt+Shift+]', does: 'next terminal', action: 'next' },
  { match: /^Digit([1-9])$/, keys: 'Alt+Shift+1…9', does: 'go to that terminal', action: 'go' },
];

export const shortcutFor = (event) => {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return null;
  for (const { match, action } of SHORTCUTS) {
    const found = match.exec(event.code);
    if (found) return { action, at: found[1] ? Number(found[1]) - 1 : null };
  }
  return null;
};

export const titled = (label, action) => `${label} (${SHORTCUTS.find((shortcut) => shortcut.action === action).keys})`;

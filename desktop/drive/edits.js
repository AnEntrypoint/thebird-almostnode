import { join } from 'node:path';

const applet = [/^/, `import { driveApplet } from ${JSON.stringify(join(import.meta.dirname, 'applet.js'))};\n`];
const listed = [applet, ['{ id: "transfers"', 'driveApplet, { id: "transfers"']];

export const driveEdits = {
  'web/src/components/TopBar.tsx': listed,
  'web/src/themes/kde/Tray.tsx': listed,
  'web/src/themes/win2k/Tray.tsx': listed,
  'web/src/themes/mobile/system.tsx': listed,
  'web/src/themes/mobile/StatusBar.tsx': [['STATUS_APPLETS = ["net"', 'STATUS_APPLETS = ["drive", "net"']],
  'web/src/themes/gnome/Panel.tsx': [
    applet,
    ['APPLETS.find(', '[driveApplet, ...APPLETS].find('],
    ['<div className="gn-panel-right">', '<div className="gn-panel-right"><driveApplet.Item open={pop?.view === driveApplet.id} onToggle={(kb) => toggle(driveApplet.id, kb)} />'],
  ],
};

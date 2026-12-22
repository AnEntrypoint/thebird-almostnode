import { join } from 'node:path';

const folder = import.meta.dirname;
const applets = [/^/, `import { driveApplet } from ${JSON.stringify(join(folder, 'drive', 'applet.js'))};\nimport { freefallApplet } from ${JSON.stringify(join(folder, 'freefall', 'applet.js'))};\n`];
const listed = [applets, ['{ id: "transfers"', 'freefallApplet, driveApplet, { id: "transfers"']];
const item = (name) => `<${name}.Item open={pop?.view === ${name}.id} onToggle={(kb) => toggle(${name}.id, kb)} />`;

export const appletEdits = {
  'web/src/components/TopBar.tsx': listed,
  'web/src/themes/kde/Tray.tsx': listed,
  'web/src/themes/win2k/Tray.tsx': listed,
  'web/src/themes/mobile/system.tsx': listed,
  'web/src/themes/mobile/StatusBar.tsx': [['STATUS_APPLETS = ["net"', 'STATUS_APPLETS = ["freefall", "drive", "net"']],
  'web/src/themes/gnome/Panel.tsx': [
    applets,
    ['APPLETS.find(', '[freefallApplet, driveApplet, ...APPLETS].find('],
    ['<div className="gn-panel-right">', `<div className="gn-panel-right">${item('freefallApplet')}${item('driveApplet')}`],
  ],
};

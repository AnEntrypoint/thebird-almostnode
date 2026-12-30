export const SHELL_NOTE_PATH = '/opt/thebird/shell.md';

export const SHELL_LIMITS = [
  'The shell is just-bash, a bash written in JavaScript, running in a browser tab; it is not Linux.',
  'No native programs run: no ELF or Mach-O binaries, apt, brew, docker, systemd or compilers (gcc, clang, cargo, go, javac). There is no ssh, vim, man or sudo.',
  'What does work: the text tools (cat, grep, rg, sed, awk, find, xargs, jq), node, npm and npx (an in-page Node for pure JavaScript packages), qjs, python3 and pip (Pyodide: pure-Python packages and the ones Pyodide builds, such as numpy), git (a subset), sqlite3, gzip, tar, zip, make, curl and wget (the browser\'s fetch, so a server that refuses web pages refuses them) and gm.',
  'Files are in /workspace, which this browser keeps.',
];

export const CRAFT_NOTE = 'The `craft` command drives the craft apps (spreadsheet gridcraft, document wordcraft, slides deckcraft, PDF pdfcraft and others) through their own commands, without clicking: craft list, craft open <app>, craft wait <app>, craft commands <app> [word], craft run <app> <id> [json], craft inspect <app>, craft render <app> [file.png]. On the web desktop it works in the app\'s own window.';

const USE = 'observe writes a screenshot to /workspace/.gm/desktop.jpg (open that file to look), act \'click 40 60\' acts, run_task <task> lets Freefall\'s own model do a task; `desktop` alone lists the rest';

const PAGE_NOTE = `The \`desktop\` command operates this web desktop's own windows through Freefall: ${USE}. The user sees it work and can stop it with Esc twice; sends, deletes and payments ask them first.`;

export const desktopNote = (offered) => {
  if (offered === 'page') return PAGE_NOTE;
  if (offered === false) return 'The `desktop` command, which operates the user\'s computer through Freefall, is not available in this page: it needs the thebird host on that computer, started with --desktop.';
  if (offered) return `The \`desktop\` command operates the user's computer through Freefall: ${USE}.`;
  return `The \`desktop\` command operates a desktop through Freefall, either this web desktop's own windows when the page is open inside it, or the user's computer when the thebird host was started with --desktop: ${USE}. Elsewhere it says it is not available.`;
};

export const BIRDMAN_NOTE = 'The `birdman` command drives the other tabs of the user\'s browser through the Birdman extension: birdman status, tabs, open <url>, read <target>, click <target> <selector>, type <target> <selector> <text>, screenshot <target>; `birdman` alone lists the rest. status says what to do when the extension is not active.';

export const gmNote = (offered) => `${SHELL_LIMITS[1]} ${desktopNote(offered)}`;

export const shellNote = (offered) => ['# This computer', '', ...[...SHELL_LIMITS, CRAFT_NOTE, BIRDMAN_NOTE, desktopNote(offered)].map((line) => `- ${line}`), ''].join('\n');

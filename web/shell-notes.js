export const SHELL_NOTE_PATH = '/opt/thebird/shell.md';

export const SHELL_LIMITS = [
  'The shell is just-bash, a bash written in JavaScript, running in a browser tab; it is not Linux.',
  'No native programs run: no ELF or Mach-O binaries, apt, brew, docker, systemd or compilers (gcc, clang, cargo, go, javac). There is no tar, zip, ssh, vim, nano, less, man, sudo or ps.',
  'What does work: the text tools (cat, grep, rg, sed, awk, find, xargs, jq), node, npm and npx (an in-page Node for pure JavaScript packages), qjs, python3 and pip (Pyodide: pure-Python packages and the ones Pyodide builds, such as numpy), git (a subset), sqlite3, gzip, curl and wget (the browser\'s fetch, so a server that refuses web pages refuses them) and gm.',
  'Files are in /workspace, which this browser keeps.',
];

const USE = 'observe writes a screenshot to /workspace/.gm/desktop.jpg (open that file to look), act \'click 40 60\' acts, run_task <task> lets Freefall\'s own model do a task; `desktop` alone lists the rest';

export const desktopNote = (offered) => {
  if (offered === false) return 'The `desktop` command, which operates the user\'s computer through Freefall, is not available in this page: it needs the thebird host on that computer, started with --desktop.';
  const where = offered ? '' : ' It works only when the page is served by the thebird host started with --desktop; elsewhere it says so.';
  return `The \`desktop\` command operates the user's computer through Freefall: ${USE}.${where}`;
};

export const gmNote = (offered) => `${SHELL_LIMITS[1]} ${desktopNote(offered)}`;

export const shellNote = (offered) => ['# This computer', '', ...[...SHELL_LIMITS, desktopNote(offered)].map((line) => `- ${line}`), ''].join('\n');

export const STATE_NOTE = 'Shell variables and exported env persist across calls for the life of the page load (a reload clears them); cwd resets to the session directory on every call: cd within a call or pass workdir. Functions, aliases and shell options last one call.';

import { SHELL_LIMITS, desktopNote } from '../shell-notes.js';

const KILLED = 'In this page host a killed job, a timed-out call and an interrupted call stop every command they started, including background subshells; their output ends with a `[killed: ...]` line that says how many commands were stopped and that nothing it started is still running, or which command did not confirm it stopped within 2 s and may still be running (check its files before trusting them).';

export const SHELL_FACTS = [KILLED, ...SHELL_LIMITS, desktopNote()].join(' ');

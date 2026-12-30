import { DESKTOP_MODES, posix, runDesktop } from 'gm-lib';
import { desktopCall, desktopOffered } from './freefall.js';
import { flushFs, mkdirSync, writeFileSync } from './shims/fs.js';

const USAGE = `usage: desktop observe                    write the screen to a JPEG file and print its path, size and mode
       desktop act 'click 40 60'...       run Freefall command lines
       desktop run_task <task>            let Freefall's own model do a task
       desktop task_status <id> | tasks | stop
       desktop set_mode ${DESKTOP_MODES.join(' | ')}
options: --image <file> for observe and act (default /workspace/.gm/desktop.jpg), --mode <mode> for run_task`;

const NEEDS_HOST = 'Freefall is reached from the web desktop, or from a page served by the thebird host on this computer: run `node bin/thebird-web-host.js start --desktop` and open the address it prints';
const INPUT = {
  observe: () => ({}),
  act: (words) => ({ lines: words }),
  run_task: (words) => ({ text: words.join(' ') }),
  task_status: ([id]) => ({ id: Number(id) }),
  tasks: () => ({}),
  stop: () => ({}),
  set_mode: ([mode]) => ({ mode }),
};
const TAKES_WORDS = new Set(['act', 'run_task', 'task_status', 'set_mode']);
const VALUED = new Set(['--image', '--mode']);

const parse = (argv) => {
  const options = {};
  const words = [];
  for (let at = 0; at < argv.length; at += 1) {
    if (VALUED.has(argv[at]) && at + 1 < argv.length) options[argv[at].slice(2)] = argv[++at];
    else words.push(argv[at]);
  }
  return { ...options, words };
};

const failed = (stderr, exitCode) => ({ stdout: '', stderr: `${stderr}\n`, exitCode });

export const desktopCommand = async (argv, { cwd = '/workspace', signal } = {}, { offered = desktopOffered, call = desktopCall } = {}) => {
  const { words: [op, ...words], image, mode } = parse(argv);
  if (!Object.hasOwn(INPUT, op ?? '') || TAKES_WORDS.has(op) !== words.length > 0) return failed(USAGE, 2);
  if (!(await offered())) return failed(`desktop: ${NEEDS_HOST}`, 1);
  try {
    const { answer, jpeg } = await runDesktop(call, { op, mode, ...INPUT[op](words) }, { signal });
    if (jpeg !== undefined) {
      const path = posix.resolve(cwd, image ?? '/workspace/.gm/desktop.jpg');
      mkdirSync(posix.dirname(path), { recursive: true });
      writeFileSync(path, Uint8Array.from(atob(jpeg), (char) => char.charCodeAt(0)));
      await flushFs();
      answer.image = path;
    }
    return { stdout: `${JSON.stringify(answer, null, 2)}\n`, stderr: '', exitCode: 0 };
  } catch (error) {
    return failed(`desktop: ${signal?.aborted ? 'stopped' : error.message}`, signal?.aborted ? 130 : 1);
  }
};

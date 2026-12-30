import { asset, unpacked } from './assets.js';

const VALUED = new Set(['-s', '--session', '--agent', '-m', '--model', '--prompt']);
const SWITCHES = new Set(['-c', '--continue', '--fork', '--auto', '--yolo']);
const COMMANDS = new Set(['chat', 'run', 'models', 'session', 'sessions', 'auth', 'providers', 'agent', 'agents']);
const RESTORE = '\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?1004l\x1b[?2004l\x1b[?2026l\x1b[?1049l\x1b[?25h\x1b[0 q\x1b[0m';

export const screened = (argv, stdin, env) => {
  if (stdin || env.THEBIRD_TERMINAL !== '1') return null;
  const words = [];
  let directory;
  for (let index = 0; index < argv.length; index += 1) {
    const word = argv[index];
    const name = word.split('=')[0];
    if (SWITCHES.has(name)) words.push(word);
    else if (VALUED.has(name)) {
      words.push(word);
      if (!word.includes('=') && index + 1 < argv.length) words.push(argv[index += 1]);
    } else if (word.startsWith('-') || COMMANDS.has(word) || directory !== undefined) return null;
    else directory = word;
  }
  return { words, directory };
};

export const openScreen = ({ argv, cwd, env, exec, signal, output, listen }, { user, port, serveFiles, createProcesses }) => {
  const decoder = new TextDecoder();
  const size = { cols: Number(env.COLUMNS) || 80, rows: Number(env.LINES) || 24 };
  let worker;
  let settle;
  const ended = new Promise((resolve) => (settle = resolve));
  let over = false;

  const post = (message, transfer) => worker.postMessage(message, transfer);
  const files = serveFiles(post);
  const processes = createProcesses(() => exec, post);

  const end = (exitCode, message, restore) => {
    if (over) return;
    over = true;
    files.close();
    processes.stop();
    signal?.removeEventListener('abort', abort);
    if (restore) output(RESTORE);
    settle({ exitCode, stderr: message ? `opencode: ${message}\n` : '' });
  };
  const stop = (exitCode, message) => {
    if (!over) worker?.terminate();
    end(exitCode, message, true);
  };
  const abort = () => stop(130);

  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  listen({
    type: (data) => worker?.postMessage({ type: 'keys', data }),
    resize: (cols, rows) => {
      Object.assign(size, { cols, rows });
      worker?.postMessage({ type: 'resize', cols, rows });
    },
  });

  unpacked(asset('tui.gzip')).then((script) => {
    if (over) return;
    worker = new Worker(script, { type: 'module', name: asset('tui.gzip') });
    worker.onerror = (event) => stop(1, event.message || 'the opencode interface could not be loaded');
    worker.onmessage = async ({ data }) => {
      if (await files.take(data)) return;
      if (data.type === 'out') output(typeof data.data === 'string' ? data.data : decoder.decode(data.data, { stream: true }));
      else if (data.type === 'exit') end(data.code, data.message, data.code !== 0);
      else processes[data.type]?.(data);
    };
    post({ type: 'boot', user, env, cwd, syncUrl: files.syncUrl, wasmUrl: asset('opentui.gzip'), port, words: argv, ...size }, [port]);
    URL.revokeObjectURL(script);
  }).catch((error) => stop(1, error.message));

  return { ended, fail: (message) => stop(1, message) };
};

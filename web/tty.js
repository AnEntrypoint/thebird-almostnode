import { page } from './page-link.js';
import { programKeys } from './keys.js';

let holder = null;

export const type = (text) => holder?.type(text);
export const resize = (cols, rows) => holder?.resize(cols, rows);

export const claimTty = ({ type: typed, resize: resized = () => {} }, { scrolls = false } = {}) => {
  if (holder) return null;
  const mine = { type: typed, resize: resized };
  holder = mine;
  page.post.raw(true, scrolls);
  return () => {
    if (holder !== mine) return;
    holder = null;
    page.post.raw(false);
  };
};

export const attended = (env = {}) => env.THEBIRD_TERMINAL === '1';

export const hasTty = (env = {}) => attended(env) && holder === null;

export const ttySize = (env = {}) => ({ cols: Number(env.COLUMNS) || 80, rows: Number(env.LINES) || 24 });

export const runScreen = (program, { env, signal }) => new Promise((resolve) => {
  let release = null;
  let working = false;
  const write = (text) => text && page.post.output(text);
  const report = () => {
    const busy = program.working?.() ?? false;
    if (busy === working) return;
    working = busy;
    page.post.working('edit', busy);
  };
  const finish = (exitCode) => {
    if (!release) return;
    write(program.close());
    signal?.removeEventListener('abort', abort);
    if (working) page.post.working('edit', false);
    release();
    release = null;
    resolve(exitCode);
  };
  const abort = () => finish(130);
  release = claimTty({
    type: (data) => {
      let out = '';
      for (const key of programKeys(data)) {
        const step = program.key(key);
        if (step?.done !== undefined) {
          write(out + (step.write ?? ''));
          finish(step.done);
          return;
        }
        out += step?.write ?? '';
      }
      write(out + program.frame());
      report();
    },
    resize: (cols, rows) => write(program.resize({ cols, rows }) + program.frame()),
  }, { scrolls: true });
  if (!release) return resolve(null);
  program.resize(ttySize(env));
  write(program.open() + program.frame());
  report();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
});

const USAGE = `usage: craft list                                the craft apps and what is loaded
       craft open <app> | wait <app> [seconds]   load an app; on the web desktop it opens in its own window
       craft commands <app> [word]               command ids, or their parameters for a word
       craft run <app> <command> [json]          run one command
       craft inspect <app> [ui]                  read the document, or the interface tree
       craft render <app> [file.png]             save a picture of the app`;

let call = null;

export const useCraft = (next) => {
  call = next;
};

const failed = (stderr, exitCode) => ({ stdout: '', stderr: `${stderr}\n`, exitCode });

const absolute = (cwd, path) => (path.startsWith('/') ? path : `${cwd.replace(/\/$/, '')}/${path}`);

const paramsOf = (text, cwd, id) => {
  if (text === undefined) return {};
  const params = JSON.parse(text);
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new SyntaxError('the parameters are a JSON object');
  return id.startsWith('file.') && typeof params.path === 'string' ? { ...params, path: absolute(cwd, params.path) } : params;
};

const inputOf = ([action, app, third, ...rest], cwd) => {
  if (action === 'list') return app === undefined ? { action } : null;
  if (!app || rest.length) return null;
  if (action === 'open' || action === 'status') return third === undefined ? { action, app } : null;
  if (action === 'wait') return { action, app, ...(third === undefined ? {} : { seconds: Number(third) }) };
  if (action === 'commands') return { action, app, ...(third === undefined ? {} : { filter: third }) };
  if (action === 'inspect') return third === undefined || third === 'ui' ? { action, app, ui: third === 'ui' } : null;
  if (action === 'render') return { action, app, ...(third === undefined ? {} : { path: absolute(cwd, third) }) };
  return null;
};

export const craftCommand = async (argv, { cwd = '/workspace', signal } = {}) => {
  let input;
  try {
    const [action, app, id, json, ...rest] = argv;
    input = action === 'run' ? (app && id && !rest.length ? { action: 'execute', app, id, params: paramsOf(json, cwd, id) } : null) : inputOf(argv, cwd);
  } catch (error) {
    return failed(`craft: ${error.message}`, 2);
  }
  if (!input) return failed(USAGE, 2);
  if (!call) return failed('craft: the craft apps are reached from the thebird page', 1);
  try {
    const text = await call(input, signal);
    const answer = JSON.parse(text);
    return answer?.error && !answer.phase ? failed(`craft: ${answer.error}`, 1) : { stdout: `${JSON.stringify(answer, null, 2)}\n`, stderr: '', exitCode: 0 };
  } catch (error) {
    return failed(`craft: ${error.message}`, 1);
  }
};

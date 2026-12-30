const USAGE = `usage: birdman status | tabs                     the extension's state; the open tabs
       birdman open <url>                        open a tab and print its targetId
       birdman navigate <target> <url>
       birdman read <target> [selector]          title, address and visible text
       birdman evaluate <target> <expression>
       birdman click <target> <selector>
       birdman type <target> <selector> <text>
       birdman submit <target> <selector> [confirm]
       birdman screenshot <target> [file.png]
       birdman close <target|owned>`;

const FORMS = {
  status: [[]],
  tabs: [[]],
  open: [['url']],
  navigate: [['target', 'url']],
  read: [['target'], ['target', 'selector']],
  evaluate: [['target', 'expression']],
  click: [['target', 'selector']],
  type: [['target', 'selector', 'text']],
  submit: [['target', 'selector'], ['target', 'selector', 'confirm']],
  screenshot: [['target'], ['target', 'path']],
  close: [['target']],
};

let call = null;

export const useBirdman = (next) => {
  call = next;
};

const failed = (stderr, exitCode) => ({ stdout: '', stderr: `${stderr}\n`, exitCode });

const absolute = (cwd, path) => (path.startsWith('/') ? path : `${cwd.replace(/\/$/, '')}/${path}`);

const inputOf = ([action, ...args], cwd) => {
  const names = Object.hasOwn(FORMS, action) ? FORMS[action].find((form) => form.length === args.length) : null;
  if (!names) return null;
  const input = Object.fromEntries(names.map((name, index) => [name, args[index]]));
  if (input.path !== undefined) input.path = absolute(cwd, input.path);
  return { action, ...input };
};

export const birdmanCommand = async (argv, { cwd = '/workspace', signal } = {}) => {
  const input = inputOf(argv, cwd);
  if (!input) return failed(USAGE, 2);
  if (!call) return failed('birdman: the browser is reached from the thebird page', 1);
  try {
    const answer = JSON.parse(await call(input, signal));
    const stdout = `${JSON.stringify(answer, null, 2)}\n`;
    return answer?.error ? { stdout: '', stderr: stdout, exitCode: 1 } : { stdout, stderr: '', exitCode: 0 };
  } catch (error) {
    return failed(`birdman: ${error.message}`, 1);
  }
};

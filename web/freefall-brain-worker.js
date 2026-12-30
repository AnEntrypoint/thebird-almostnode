import { link } from './rpc.js';
import { BRAIN_EDITS, BRAIN_FILES, BRAIN_PACKAGES, BRAIN_WHEELS, FREEFALL } from './freefall-pin.js';
import { BRIDGE } from './freefall-bridge.js';
import { PYODIDE_HOSTS } from './pyodide-hosts.js';

const SOURCE_HOSTS = ['https://cdn.jsdelivr.net/gh/walidboulanouar/freefall@', 'https://fastly.jsdelivr.net/gh/walidboulanouar/freefall@'];
const ROOT = '/opt/freefall';
const STATE = '/home/pyodide/.freefall';

const firstHost = async (hosts, load) => {
  let failure;
  for (const host of hosts) {
    try {
      return await load(host);
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
};

const fetchSource = async (path) => firstHost(SOURCE_HOSTS, async (host) => {
  const response = await fetch(`${host}${FREEFALL.commit}/src/${path}`);
  if (!response.ok) throw new Error(`Freefall source ${path}: HTTP ${response.status}`);
  return response.text();
});

export const applyEdits = (path, text) => BRAIN_EDITS.filter((edit) => edit.file === `src/${path}`).reduce((current, { find, replace }) => {
  if (current.split(find).length !== 2) throw new Error(`the pinned Freefall no longer matches an edit of ${path}`);
  return current.replace(find, () => replace);
}, text);

const page = link(self, {});
const report = (text) => page.post.status(text);
let python = null;
let bridge = null;
let saving = null;

const syncState = (populate) => new Promise((resolve, reject) => python.FS.syncfs(populate, (error) => (error ? reject(error) : resolve())));
const save = () => {
  saving ??= new Promise((resolve) => setTimeout(resolve, 500)).then(() => syncState(false)).catch((error) => console.warn(`freefall: state not saved: ${error?.message ?? error}`)).finally(() => {
    saving = null;
  });
};

const boot = async () => {
  report('Loading Python');
  python = await firstHost(PYODIDE_HOSTS, async (base) => {
    const { loadPyodide } = await import(`${base}pyodide.mjs`);
    return loadPyodide({ indexURL: base });
  });
  python.FS.mkdirTree(STATE);
  python.FS.mount(python.FS.filesystems.IDBFS, {}, STATE);
  await syncState(true).catch((error) => console.warn(`freefall: earlier state not read: ${error?.message ?? error}`));
  report('Loading Freefall');
  const [, sources] = await Promise.all([
    python.loadPackage(BRAIN_PACKAGES, { messageCallback: () => {} }),
    Promise.all(BRAIN_FILES.map(async (path) => [path, applyEdits(path, await fetchSource(path))])),
  ]);
  for (const [path, text] of sources) {
    python.FS.mkdirTree(`${ROOT}/${path.slice(0, path.lastIndexOf('/'))}`);
    python.FS.writeFile(`${ROOT}/${path}`, text);
  }
  python.FS.writeFile(`${ROOT}/freefall_bridge.py`, BRIDGE);
  const micropip = python.pyimport('micropip');
  await micropip.install.callKwargs(BRAIN_WHEELS, { deps: false });
  python.runPython(`import sys\nsys.path.insert(0, ${JSON.stringify(ROOT)})`);
  bridge = python.pyimport('freefall_bridge');
};

let booting = null;

Object.assign(page.table, {
  start: async (model) => {
    booting ??= boot().catch((error) => {
      booting = null;
      throw error;
    });
    await booting;
    bridge.configure(JSON.stringify(model));
  },
  configure: (model) => bridge.configure(JSON.stringify(model)),
  connect: () => bridge.connect((text) => page.post.message(text), (reason) => page.post.closed(reason)),
  receive: (item) => bridge.receive(item),
  disconnect: () => {
    bridge.disconnect();
    save();
  },
  control: async (request) => {
    const reply = await bridge.control(request);
    save();
    return reply;
  },
});
page.post.ready();

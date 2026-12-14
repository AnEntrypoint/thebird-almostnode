import { onGmStatus, gmStatus, gmStatusText } from 'gm-lib';
import { isPushDue } from './state-push.js';
import { endpoint, serverReady } from './thebird-base.js';

const PUSH_INTERVAL_MS = 2000;
const GM_CARD_ID = 'gm-status';

export function observeRuns(client, { now = () => Date.now(), onFinish = () => {} } = {}) {
  const current = { command: null, startedAt: null, exitCode: null, cwd: null };
  const finish = () => {
    current.command = null;
    current.startedAt = null;
  };
  const observed = Object.create(client, {
    run: { value(command) {
      current.command = command;
      current.startedAt = now();
      return client.run(command).then((result) => {
        current.exitCode = result?.exitCode ?? null;
        finish();
        onFinish(command, result);
        return result;
      }, (error) => {
        current.exitCode = null;
        finish();
        throw error;
      });
    } },
    cwd: { value() {
      return client.cwd().then((cwd) => {
        current.cwd = cwd;
        return cwd;
      });
    } },
  });
  return { client: observed, current };
}

const paneOf = (term) => {
  const buffer = term.buffer.active;
  const lines = [];
  for (let row = 0; row < term.rows; row++) lines.push(buffer.getLine(buffer.viewportY + row)?.translateToString(true) ?? '');
  return {
    cols: term.cols,
    rows: term.rows,
    cursor: { x: buffer.cursorX, y: buffer.baseY + buffer.cursorY - buffer.viewportY },
    lines,
  };
};

const runOf = (current, body) => ({
  busy: body.dataset.busy === 'true',
  command: current.command,
  cwd: current.cwd,
  lastExitCode: current.exitCode,
  startedAt: current.startedAt,
  engine: {
    shell: body.dataset.engine ?? null,
    boot: body.dataset.boot ?? null,
    tui: body.dataset.tui ?? null,
    renderer: body.dataset.renderer ?? null,
  },
});

const gmPayload = () => {
  const status = gmStatus();
  return {
    bottomLine: status.state === 'running' ? gmStatusText(status) : null,
    activeRun: null,
    browser: null,
    updatedAt: status.updatedAt,
  };
};

export function localThebirdSnapshot({ term, current, body = document.body }) {
  return { pane: paneOf(term), run: runOf(current, body), gm: gmPayload() };
}

export function startThebirdState({ term, current, body = document.body }) {
  let sent = null;
  let sentAt = 0;
  let timer = null;

  const stop = () => clearInterval(timer);

  const snapshot = () => localThebirdSnapshot({ term, current, body });

  const push = () => {
    const json = JSON.stringify(snapshot());
    const now = Date.now();
    if (!isPushDue({ json, sent, sentAt, now })) return;
    sent = json;
    sentAt = now;
    if (document.querySelector('meta[name="thebird-static"]')) {
      stop();
      return;
    }
    if (globalThis.__thebirdStatePosting) return;
    globalThis.__thebirdStatePosting = true;
    serverReady().then(() => fetch(endpoint('state'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: json })).then((response) => {
      if (!response.ok) stop();
    }, stop).finally(() => { globalThis.__thebirdStatePosting = false; });
  };

  const showGmStatus = (status) => {
    const features = globalThis.THEBIRD_FEATURES;
    const spec = { title: 'gm', status: gmStatusText(status) };
    if (features.list().some((feature) => feature.id === GM_CARD_ID)) features.update(GM_CARD_ID, spec);
    else features.register(GM_CARD_ID, spec, { source: 'thebird' });
  };

  showGmStatus(gmStatus());
  onGmStatus(showGmStatus);
  timer = setInterval(push, PUSH_INTERVAL_MS);
  push();
  return { push, stop };
}

import { mcpServer } from 'gm-lib';
const DEFAULT_LINES = 60;
const MAX_LINES = 500;
const SNAPSHOT_KEYS = ['pane', 'run', 'gm'];

export const thebirdHub = ({ now = Date.now, staleMs = 5000 } = {}) => {
  let latest = null;
  const fresh = () => {
    const ageMs = now() - latest.updatedAt;
    return { current: ageMs <= staleMs, ageMs, stale: ageMs > staleMs };
  };
  const lines = (count) => (Number.isFinite(count) ? Math.min(MAX_LINES, Math.max(1, Math.trunc(count))) : DEFAULT_LINES);
  const tools = {
    thebird_pane: {
      description: 'Read the last lines of the thebird terminal screen from the latest page snapshot (read-only). The blank rows below the cursor and the last written line are left out, so the last lines are the last ones with text.',
      input: { type: 'object', properties: { lines: { type: 'number', minimum: 1, maximum: MAX_LINES } }, additionalProperties: false },
      run(args) {
        if (latest === null) return { current: false, stale: true, ageMs: null, lines: [] };
        const pane = latest.pane ?? {};
        const rows = Array.isArray(pane.lines) ? pane.lines.map(String) : [];
        const written = rows.findLastIndex((line) => line.trim() !== '');
        const screen = rows.slice(0, Math.max(written, Number.isInteger(pane.cursor?.y) ? pane.cursor.y : -1) + 1);
        return { updatedAt: latest.updatedAt, ...fresh(), cols: pane.cols ?? null, rows: pane.rows ?? null, cursor: pane.cursor ?? null, lines: screen.slice(-lines(args.lines)) };
      },
    },
    thebird_run: {
      description: 'Read the latest run snapshot: busy state, current command, cwd, last exit code, engine states and gm status (read-only).',
      run() {
        if (latest === null) return { updatedAt: null, current: false, stale: true, ageMs: null };
        const base = { ...(latest.run ?? {}), updatedAt: latest.updatedAt, ...fresh() };
        return latest.gm === undefined ? base : { ...base, gm: latest.gm };
      },
    },
  };
  return {
    tools,
    server: mcpServer({ info: { name: 'thebird', version: '0.2.0' }, tools }),
    store(value) {
      latest = { ...Object.fromEntries(SNAPSHOT_KEYS.filter((key) => typeof value[key] === 'object').map((key) => [key, value[key]])), updatedAt: now() };
    },
    get latest() {
      return latest;
    },
  };
};

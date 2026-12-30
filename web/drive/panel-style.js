export const PANEL_STYLE = `
#drive-toggle { position: fixed; right: 84px; bottom: 40px; z-index: 20; display: flex; align-items: center; gap: 6px; font: 12px monospace; background: #1b1b1b; color: #ddd; border: 1px solid #444; padding: 3px 8px; cursor: pointer; }
#drive-toggle .dot { width: 8px; height: 8px; border-radius: 50%; background: #666; }
#drive-toggle[data-level="ok"] .dot { background: #45d483; }
#drive-toggle[data-level="busy"] .dot { background: #7cb7ff; }
#drive-toggle[data-level="attention"] .dot { background: #f5a524; }
#drive-toggle[data-level="error"] .dot { background: #ff7a7e; }
#tabs #drive-toggle { position: static; flex: none; }
html[data-embed] #drive-toggle, html[data-embed] #drive-panel { display: none !important; }
#drive-panel { position: fixed; right: 8px; bottom: 72px; z-index: 19; box-sizing: border-box; width: min(28rem, calc(100vw - 16px)); max-height: calc(100vh - 128px); overflow: auto; display: flex; flex-direction: column; gap: 10px; padding: 12px; background: #111; color: #ddd; border: 1px solid #444; font: 13px/1.45 system-ui, sans-serif; overflow-wrap: anywhere; }
#drive-panel[hidden], #drive-panel [hidden] { display: none !important; }
#drive-panel > div, #drive-panel details > :not(summary) { display: flex; flex-direction: column; gap: 6px; margin: 6px 0 0; }
#drive-panel header { display: flex; gap: 8px; align-items: flex-start; }
#drive-panel header > div { flex: 1; min-width: 0; }
#drive-panel h2 { margin: 0; font-size: 14px; }
#drive-panel h3 { margin: 4px 0 0; font-size: 13px; }
#drive-panel p { margin: 0; }
#drive-panel a { color: #7cb7ff; }
#drive-panel .quiet { color: #999; font-size: 12px; }
#drive-panel .trouble { color: #ff9a9d; border: 1px solid #6b2a2c; padding: 6px 8px; }
#drive-panel button, #drive-panel .button { font: inherit; font-size: 12px; background: #1b1b1b; color: #ddd; border: 1px solid #555; border-radius: 4px; padding: 3px 10px; cursor: pointer; text-decoration: none; }
#drive-panel button.main, #drive-panel .button.main { background: #1d4f8c; border-color: #2a6fc0; color: #fff; }
#drive-panel > div > button, #drive-panel form > button { align-self: flex-start; }
#drive-panel button:disabled { opacity: .5; cursor: default; }
#drive-panel form { display: flex; flex-direction: column; gap: 6px; margin: 0; }
#drive-panel label { display: flex; flex-direction: column; gap: 2px; }
#drive-panel input { font: 12px monospace; min-width: 0; background: #000; color: #eee; border: 1px solid #555; padding: 4px; }
#drive-panel ol { margin: 0; padding-left: 1.4em; display: flex; flex-direction: column; gap: 6px; }
#drive-panel .code { display: inline-block; margin: 0 6px; padding: 2px 10px; border: 1px dashed #888; font: bold 18px monospace; letter-spacing: .05em; user-select: all; }
#drive-panel dl { margin: 0; border: 1px solid #333; }
#drive-panel dl > div { display: grid; grid-template-columns: 8.5em 1fr auto; gap: 8px; align-items: center; padding: 5px 8px; }
#drive-panel dl > div + div { border-top: 1px solid #333; }
#drive-panel dt { font-weight: 600; display: flex; align-items: center; gap: 6px; }
#drive-panel dt::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: #666; }
#drive-panel [data-level="ok"] dt::before { background: #45d483; }
#drive-panel [data-level="busy"] dt::before { background: #7cb7ff; }
#drive-panel [data-level="attention"] dt::before { background: #f5a524; }
#drive-panel [data-level="error"] dt::before { background: #ff7a7e; }
#drive-panel dd { margin: 0; min-width: 0; }
#drive-panel ul { margin: 0; padding: 0; list-style: none; }
#drive-panel li { padding: 4px 0; border-top: 1px solid #2a2a2a; }
#drive-panel ul li { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: center; }
#drive-panel ul li > :first-child { flex: 1 1 12em; min-width: 0; }
#drive-panel ul li small { color: #999; }
#drive-panel progress { flex: 1 0 100%; height: 5px; }
#drive-panel summary { cursor: pointer; font-weight: 600; }
`;

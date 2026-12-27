const CUT_LINES = 8;
const CUT_COLUMNS = 200;

export const styles = (on) => {
  const wrap = (open) => (text) => (on ? `\u001b[${open}m${text}\u001b[0m` : text);
  return { dim: wrap('2'), bold: wrap('1'), red: wrap('31'), green: wrap('32'), yellow: wrap('33'), cyan: wrap('36') };
};

export const summary = (input) => {
  const value = input.command ?? input.path ?? input.filePath ?? input.pattern ?? input.url ?? input.query ?? input.description ?? input.code;
  const text = String(value ?? (Object.keys(input).length ? JSON.stringify(input) : '')).replaceAll('\n', ' ⏎ ');
  return text.length > CUT_COLUMNS ? `${text.slice(0, CUT_COLUMNS)}…` : text;
};

export const textOfContent = (content) => (content ?? []).map((part) => (part.type === 'text' ? part.text : `[${part.mime ?? part.type}]`)).join('\n');

export const excerpt = (text) => {
  const lines = text.replace(/\n+$/, '').split('\n').filter((line, at) => at > 0 || line.trim());
  const kept = lines.slice(0, CUT_LINES).map((line) => (line.length > CUT_COLUMNS ? `${line.slice(0, CUT_COLUMNS)}…` : line));
  if (lines.length > CUT_LINES) kept.push(`… ${lines.length - CUT_LINES} more lines`);
  return kept.map((line) => `  ${line}`).join('\n');
};

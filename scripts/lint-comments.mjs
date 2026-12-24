import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'acorn';

const root = join(import.meta.dirname, '..');
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);

const matches = (pattern) => (text) => [...text.matchAll(pattern)].map((match) => ({ at: match.index, value: match[0] }));
const hash = matches(/^\s*#(?!!).*/gm);
const style = matches(/\/\*[\s\S]*?\*\//g);
const native = (text) => matches(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/.*|\/\*[\s\S]*?\*\//g)(text).filter(({ value }) => value.startsWith('/'));
const markup = matches(/<!--[\s\S]*?-->/g);

const code = (text) => {
  const found = [];
  parse(text, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true, onComment: (block, value, at) => text.startsWith('#!') && at === 0 ? null : found.push({ at, value }) });
  return found;
};

const inside = (tag, rule) => (text) => [...text.matchAll(new RegExp(`(<${tag}\\b[^>]*>)([\\s\\S]*?)</${tag}>`, 'gi'))]
  .flatMap((match) => rule(match[2]).map(({ at, value }) => ({ at: match.index + match[1].length + at, value })));
const page = (text) => [markup, inside('script', code), inside('style', style)].flatMap((rule) => rule(text));

const RULES = [
  [/\.[cm]?js$/, code],
  [/\.html$/, page],
  [/\.md$/, markup],
  [/\.css$/, style],
  [/\.[ch]$/, native],
  [/\.(sh|yml|py)$|(^|\/)\.gitignore$/, hash],
  [/\.(json|txt|cnf)$/, () => []],
];
const ruleOf = (file, text) => RULES.find(([pattern]) => pattern.test(file))?.[1] ?? (/^#!.*sh$/m.test(text.split('\n')[0]) ? hash : null);

const problems = tracked.flatMap((file) => {
  const text = readFileSync(join(root, file), 'utf8');
  const rule = ruleOf(file, text);
  if (!rule) return [`${file}: no comment rule for this kind of file`];
  return rule(text).map(({ at, value }) => `${file}:${text.slice(0, at).split('\n').length}: ${value.trim().slice(0, 100)}`);
});

problems.forEach((problem) => console.log(problem));
console.log(`${tracked.length} files, ${problems.length} comments`);
if (problems.length) process.exitCode = 1;

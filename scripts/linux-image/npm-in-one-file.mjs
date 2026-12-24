import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { build } from 'esbuild';

const ENTRY = `
const validateEngines = require('./cli/validate-engines.js');
module.exports = (process) => validateEngines(process, () => require('./cli/entry.js'));
module.exports.npx = () => require('../bin/npx-cli.js');
`;
const COMMAND = 'require(`./commands/${command}`)';

const once = (text, from, to) => {
  if (text.split(from).length !== 2) throw new Error(`npm no longer has ${from} once in lib/npm.js`);
  return text.replace(from, () => to);
};

export const npmInOneFile = async (npm) => {
  const lib = join(npm, 'lib');
  const cli = join(lib, 'cli.js');
  const commands = readdirSync(join(lib, 'commands')).map((name) => `${JSON.stringify(name.replace(/\.js$/, ''))}: () => require('./commands/${name}')`);
  const setup = ({ onLoad }) => onLoad({ filter: /\.js$/ }, ({ path }) => {
    if (path === cli) return { contents: ENTRY };
    const text = readFileSync(path, 'utf8');
    if (path === join(lib, 'npm.js')) return { contents: once(text, COMMAND, `({ ${commands} })[command]()`) };
    if (dirname(path) === lib) return undefined;
    const place = (to) => `require('node:path').join(__dirname, ${JSON.stringify(relative(lib, join(dirname(path), to)))})`;
    return { contents: text.replace(/require\.resolve\('(\.\/[^']+)'\)|(?<![.\w])__dirname\b/g, (_, to = '') => place(to)) };
  });
  const { outputFiles } = await build({ entryPoints: [cli], write: false, bundle: true, minify: true, keepNames: true, platform: 'node', format: 'cjs', target: 'node24', external: ['node-gyp/*'], plugins: [{ name: 'npm', setup }] });
  return `(function (exports, require, module, __filename, __dirname) {${outputFiles[0].text}})`;
};

const { readFileSync } = require('node:fs');
const { constants, Script } = require('node:vm');

const filename = `${__dirname}/all.js`;
const script = new Script(readFileSync(filename, 'latin1'), { filename, cachedData: readFileSync(`${__dirname}/all.bin`), importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
script.runInThisContext()(exports, require, module, filename, __dirname);

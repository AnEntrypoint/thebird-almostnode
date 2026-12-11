import { fileCommands } from './files.js';
import { textCommands } from './text.js';
import { sedCommands } from './sed.js';
import { awkCommands } from './awk.js';
import { jqCommands } from './jq.js';
import { diffCommands } from './diff.js';
import { miscCommands } from './misc.js';

export const coreutils = {
  ...fileCommands,
  ...textCommands,
  ...sedCommands,
  ...awkCommands,
  ...jqCommands,
  ...diffCommands,
  ...miscCommands,
};

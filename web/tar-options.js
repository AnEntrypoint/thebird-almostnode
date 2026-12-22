const MODES = "'-Acdtrux', '--delete' or  '--test-label'";
const MODE_OF = { create: 'c', list: 't', extract: 'x', get: 'x', append: 'r', update: 'u', diff: 'd', compare: 'd', delete: 'delete' };
const FLAG = 'flag';
const VALUE = 'value';
const OPTIONAL = 'optional';
const COMPRESSORS = { '--bzip2': 'bzip2', '--xz': 'xz', '--lzma': 'lzma', '--lzip': 'lzip', '--lzop': 'lzop', '--zstd': 'zstd', '--compress': 'compress', '--uncompress': 'compress' };

const SHORT = {
  c: ['mode', FLAG], t: ['mode', FLAG], x: ['mode', FLAG], r: ['mode', FLAG], u: ['mode', FLAG], d: ['mode', FLAG],
  z: ['gzip', FLAG], j: ['--bzip2', FLAG], J: ['--xz', FLAG], Z: ['--compress', FLAG], a: ['auto', FLAG], I: ['program', VALUE],
  v: ['verbose', FLAG], f: ['file', VALUE], C: ['directory', VALUE], O: ['toStdout', FLAG], T: ['filesFrom', VALUE], X: ['excludeFrom', VALUE],
  k: ['keep', FLAG], h: ['dereference', FLAG], P: ['absolute', FLAG], m: ['touch', FLAG], p: ['permissions', FLAG], H: ['ignored', VALUE], b: ['ignored', VALUE],
  o: ['ignored', FLAG], U: ['ignored', FLAG], S: ['ignored', FLAG], W: ['ignored', FLAG], i: ['ignored', FLAG], s: ['ignored', FLAG], n: ['ignored', FLAG], w: null,
};

const IGNORED = ['no-same-owner', 'same-owner', 'no-same-permissions', 'unlink-first', 'sparse', 'one-file-system', 'verify', 'ignore-zeros', 'preserve-order', 'same-order', 'posix', 'old-archive', 'portability', 'recursion', 'xattrs', 'no-xattrs', 'acls', 'no-acls', 'selinux', 'no-selinux', 'no-overwrite-dir', 'overwrite-dir', 'delay-directory-restore', 'no-delay-directory-restore', 'force-local', 'no-seek', 'seek', 'check-device', 'no-check-device', 'keep-directory-symlink', 'no-auto-compress', 'read-full-records', 'recursive-unlink'];

const LONG = {
  create: SHORT.c, list: SHORT.t, extract: SHORT.x, get: SHORT.x, append: SHORT.r, update: SHORT.u, diff: SHORT.d, compare: SHORT.d, delete: ['mode', FLAG],
  gzip: SHORT.z, gunzip: SHORT.z, ungzip: SHORT.z, bzip2: SHORT.j, xz: SHORT.J, lzma: ['--lzma', FLAG], lzip: ['--lzip', FLAG], lzop: ['--lzop', FLAG], zstd: ['--zstd', FLAG], compress: SHORT.Z, uncompress: SHORT.Z,
  'auto-compress': SHORT.a, 'use-compress-program': SHORT.I, verbose: SHORT.v, file: SHORT.f, directory: SHORT.C, 'to-stdout': SHORT.O, 'files-from': SHORT.T, 'exclude-from': SHORT.X,
  'keep-old-files': SHORT.k, 'skip-old-files': ['skip', FLAG], overwrite: ['overwrite', FLAG], dereference: SHORT.h, 'hard-dereference': ['hardDereference', FLAG], 'absolute-names': SHORT.P, touch: SHORT.m, 'preserve-permissions': SHORT.p, 'same-permissions': SHORT.p,
  exclude: ['exclude', VALUE], 'exclude-vcs': ['excludeVcs', FLAG], anchored: ['anchored', FLAG], 'no-anchored': ['anchored', FLAG], wildcards: ['wildcards', FLAG], 'no-wildcards': ['wildcards', FLAG], 'wildcards-match-slash': ['matchSlash', FLAG], 'no-wildcards-match-slash': ['matchSlash', FLAG], 'ignore-case': ['ignoreCase', FLAG], 'no-ignore-case': ['ignoreCase', FLAG],
  'strip-components': ['strip', VALUE], 'one-top-level': ['topLevel', OPTIONAL], transform: ['transform', VALUE], xform: ['transform', VALUE], 'show-transformed-names': ['showTransformed', FLAG], 'show-stored-names': ['showTransformed', FLAG],
  null: ['nul', FLAG], 'no-null': ['nul', FLAG], owner: ['owner', VALUE], group: ['group', VALUE], 'numeric-owner': ['numeric', FLAG], mtime: ['mtime', VALUE], mode: ['chmod', VALUE], sort: ['sort', VALUE],
  'no-recursion': ['noRecursion', FLAG], 'remove-files': ['removeFiles', FLAG], totals: ['totals', OPTIONAL], help: ['help', FLAG], usage: ['help', FLAG],
  format: ['ignored', VALUE], 'blocking-factor': ['ignored', VALUE], 'record-size': ['ignored', VALUE], warning: ['ignored', VALUE], 'quoting-style': ['ignored', VALUE], checkpoint: ['ignored', OPTIONAL], 'pax-option': ['ignored', VALUE], label: ['ignored', VALUE],
  ...Object.fromEntries(IGNORED.map((name) => [name, ['ignored', FLAG]])),
};

export class TarUsage extends Error {
  constructor(message, exitCode = 64) {
    super(message);
    this.exitCode = exitCode;
  }
}

const VCS = ['CVS', 'RCS', 'SCCS', '.git', '.gitignore', '.gitattributes', '.gitmodules', '.cvsignore', '.svn', '.arch-ids', '{arch}', '=RELEASE-ID', '=meta-update', '=update', '.bzr', '.bzrignore', '.bzrtags', '.hg', '.hgignore', '.hgtags', '_darcs'];

export const parseTarArgs = (argv) => {
  const options = { mode: null, gzip: false, compressor: null, auto: false, verbose: 0, file: null, toStdout: false, strip: 0, excludes: [], operands: [], keep: null, overwrite: false, dereference: false, hardDereference: false, absolute: false, touch: false, wildcards: null, transforms: [], showTransformed: false, owner: null, group: null, numeric: false, mtime: null, chmod: null, recursion: true, removeFiles: false, totals: false, topLevel: null, help: false };
  const matching = { anchored: null, matchSlash: true, ignoreCase: false };
  let nul = false;
  const trailing = [];
  const setMode = (letter) => {
    if (options.mode && options.mode !== letter) throw new TarUsage(`You may not specify more than one ${MODES} option`, 2);
    options.mode = letter;
  };
  const exclude = (rule, shown) => {
    options.excludes.push({ ...rule, anchored: matching.anchored ?? false, wildcards: options.wildcards ?? true, matchSlash: matching.matchSlash, ignoreCase: matching.ignoreCase });
    if (shown) trailing.push(shown);
  };
  const operand = (entry) => {
    options.operands.push({ ...entry, excludes: options.excludes.length });
    if (entry.kind !== 'directory') trailing.length = 0;
  };
  const apply = (key, value, spelled) => {
    const on = !spelled.startsWith('--no-');
    if (key === 'mode') setMode(MODE_OF[spelled.slice(2)] ?? spelled);
    else if (COMPRESSORS[key]) options.compressor = COMPRESSORS[key];
    else if (key === 'program') {
      const program = value.split(/\s+/)[0].split('/').pop();
      if (program === 'gzip' || program === 'pigz' || program === 'gunzip') options.gzip = true;
      else if (program !== 'cat') options.compressor = program;
    } else if (key === 'verbose') options.verbose++;
    else if (key === 'directory') {
      operand({ kind: 'directory', value });
      trailing.push(`-C '${value}'`);
    } else if (key === 'filesFrom') operand({ kind: 'list', value, nul });
    else if (key === 'excludeFrom') exclude({ file: value }, `--exclude-from '${value}'`);
    else if (key === 'exclude') exclude({ pattern: value }, `--exclude '${value}'`);
    else if (key === 'excludeVcs') VCS.forEach((pattern) => exclude({ pattern }));
    else if (key === 'nul') nul = on;
    else if (key === 'wildcards') options.wildcards = on;
    else if (key === 'anchored' || key === 'matchSlash' || key === 'ignoreCase') matching[key] = on;
    else if (key === 'keep' || key === 'skip') options.keep = key;
    else if (key === 'strip') {
      if (!/^\d+$/.test(value)) throw new TarUsage(`${value}: Invalid number of elements`, 2);
      options.strip = Number(value);
    } else if (key === 'transform') options.transforms.push(value);
    else if (key === 'noRecursion') options.recursion = false;
    else if (key === 'topLevel') options.topLevel = value ?? true;
    else if (key === 'showTransformed') options.showTransformed = true;
    else if (['file', 'owner', 'group', 'mtime', 'chmod'].includes(key)) options[key] = value;
    else if (key === 'sort') {
      if (!['name', 'none', 'inode'].includes(value)) throw new TarUsage(`invalid argument '${value}' for '--sort'\nValid arguments are:\n  - 'none'\n  - 'name'\n  - 'inode'`, 2);
    } else if (key !== 'ignored') options[key] = true;
  };
  for (let at = 0; at < argv.length; at++) {
    const arg = argv[at];
    if (at === 0 && !arg.startsWith('-')) {
      for (const letter of arg) {
        const known = SHORT[letter];
        if (!known) throw new TarUsage(`invalid option -- '${letter}'`);
        if (known[1] === FLAG) apply(known[0], null, letter);
        else {
          if (at + 1 >= argv.length) throw new TarUsage(`Old option '${letter}' requires an argument.`, 2);
          apply(known[0], argv[++at], letter);
        }
      }
    } else if (arg === '--') {
      argv.slice(at + 1).forEach((value) => operand({ kind: 'name', value }));
      break;
    } else if (arg.startsWith('--')) {
      const [typed, inline] = arg.slice(2).split(/=(.*)/s);
      const matches = Object.keys(LONG).filter((name) => name.startsWith(typed));
      const name = matches.includes(typed) ? typed : new Set(matches.map((one) => LONG[one])).size === 1 ? matches[0] : null;
      if (name === null) throw new TarUsage(matches.length ? `option '${arg}' is ambiguous; possibilities: ${matches.map((one) => `'--${one}'`).join(' ')}` : `unrecognized option '${arg}'`);
      const [key, kind] = LONG[name];
      if (kind === FLAG && inline !== undefined) throw new TarUsage(`option '--${name}' doesn't allow an argument`);
      if (kind === VALUE && inline === undefined && at + 1 >= argv.length) throw new TarUsage(`option '--${name}' requires an argument`);
      apply(key, kind === VALUE ? inline ?? argv[++at] : inline ?? null, `--${name}`);
    } else if (arg.startsWith('-') && arg.length > 1) {
      for (let index = 1; index < arg.length; index++) {
        const letter = arg[index];
        const known = SHORT[letter];
        if (!known) throw new TarUsage(`invalid option -- '${letter}'`);
        if (known[1] === FLAG) {
          apply(known[0], null, letter);
          continue;
        }
        const rest = arg.slice(index + 1);
        if (!rest && at + 1 >= argv.length) throw new TarUsage(`option requires an argument -- '${letter}'`);
        apply(known[0], rest || argv[++at], letter);
        break;
      }
    } else operand({ kind: 'name', value: arg });
  }
  const named = options.operands.some((entry) => entry.kind !== 'directory');
  return { ...options, matching, useless: named ? trailing : [] };
};

export const TAR_HELP = `Usage: tar [OPTION...] [FILE]...
GNU 'tar' saves many files together into a single tape or disk archive, and can
restore individual files from the archive.

Examples:
  tar -cf archive.tar foo bar  # Create archive.tar from files foo and bar.
  tar -tvf archive.tar         # List all files in archive.tar verbosely.
  tar -xf archive.tar          # Extract all files from archive.tar.

 Main operation mode:
  -c, --create               create a new archive
  -d, --diff, --compare      find differences between archive and file system
      --delete               delete from the archive
  -r, --append               append files to the end of an archive
  -t, --list                 list the contents of an archive
  -u, --update               only append files newer than copy in archive
  -x, --extract, --get       extract files from an archive

 Local file selection:
  -C, --directory=DIR        change to directory DIR
      --exclude=PATTERN      exclude files, given as a PATTERN
      --exclude-vcs          exclude version control system directories
  -h, --dereference          follow symlinks; archive the files they point to
      --no-recursion         avoid descending automatically in directories
      --null                 -T reads null-terminated names
  -P, --absolute-names       don't strip leading '/'s from file names
      --remove-files         remove files after adding them to the archive
  -T, --files-from=FILE      get names to extract or create from FILE
  -X, --exclude-from=FILE    exclude patterns listed in FILE

 File name matching and transformation:
      --anchored, --ignore-case, --wildcards, --no-wildcards-match-slash
      --strip-components=NUMBER   strip NUMBER leading components from file names
      --transform=EXPRESSION, --xform=EXPRESSION   use sed replace EXPRESSION
      --show-transformed-names    show file names after transformation

 Overwrite control and extraction:
  -k, --keep-old-files       don't replace existing files, treat them as errors
  -m, --touch                don't extract file modified time
      --one-top-level[=DIR]  create a subdirectory to extract into
  -O, --to-stdout            extract files to standard output
      --overwrite            overwrite existing files when extracting
      --skip-old-files       don't replace existing files, silently skip them

 File attributes:
      --group=NAME, --owner=NAME, --numeric-owner
      --mode=CHANGES         force (symbolic) mode CHANGES for added files
      --mtime=DATE-OR-FILE   set mtime for added files
      --sort=ORDER           directory sorting order: none, name or inode

 Archive selection, compression and output:
  -a, --auto-compress        use archive suffix to determine the compression
  -f, --file=ARCHIVE         use archive file; '-' is standard input or output
  -I, --use-compress-program=PROG   gzip or pigz
  -z, --gzip, --gunzip       filter the archive through gzip
      --totals               print total bytes after processing the archive
  -v, --verbose              verbosely list files processed

The in-page shell compresses with gzip only.
`;

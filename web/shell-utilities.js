import { awkCommand } from './shell-awk.js';
import { findCommand } from './find-command.js';
import { dfCommand, freeCommand, installCommand, linkCommand, ownerCommand, syncCommand, truncateCommand } from './shell-files.js';
import { headCommand, tailCommand } from './shell-ends.js';
import { historyCommand } from './shell-history.js';
import { envCommand } from './shell-env.js';
import { getoptCommand } from './shell-getopt.js';
import { grepCommand } from './shell-grep.js';
import { gzipCommand } from './shell-gzip.js';
import { hexdumpCommand } from './shell-hexdump.js';
import { jqCommand } from './shell-jq.js';
import { lnCommand } from './shell-ln.js';
import { dirCommand, lsCommand, vdirCommand } from './shell-ls.js';
import { factorCommand, numfmtCommand } from './shell-numbers.js';
import { flockCommand, ioniceCommand, niceCommand, pagerCommand, setsidCommand, stdbufCommand } from './shell-run.js';
import { echoCommand, printfCommand } from './shell-printf.js';
import { cutCommand, pasteCommand } from './shell-cut.js';
import { cpCommand, mvCommand } from './shell-copy.js';
import { diffCommand } from './shell-diff.js';
import { duCommand } from './shell-du.js';
import { mkdirCommand, rmdirCommand } from './shell-dirs.js';
import { commCommand, joinCommand } from './shell-join.js';
import { catCommand, expandCommand, foldCommand, nlCommand, revCommand, stringsCommand, teeCommand, unexpandCommand } from './shell-lines.js';
import { seqCommand } from './shell-seq.js';
import { trCommand } from './shell-tr.js';
import { wcCommand } from './shell-wc.js';
import { splitCommand } from './split-command.js';
import { chmodCommand } from './shell-mode.js';
import { rmCommand } from './shell-remove.js';
import { basenameCommand, dirnameCommand } from './shell-names.js';
import { sedCommand } from './shell-sed.js';
import { sortCommand } from './shell-sort.js';
import { CHECKSUM_COMMANDS, checksumCommand, cksumCommand, sumCommand } from './shell-sum.js';
import { basencCommand, csplitCommand, envsubstCommand, fmtCommand, iconvCommand, shufCommand, tacCommand, tsortCommand, uniqCommand } from './shell-text.js';
import { xargsCommand } from './shell-xargs.js';
import { unzipCommand, zipCommand } from './shell-zip.js';
import { SYSTEM_COMMANDS } from './system-commands.js';
import { textBytes } from './shell-bytes.js';
import { MERGED_VARIABLE } from './shell-order.js';

const errorsFirst = (run) => async (args, ctx) => {
  const result = await run(args, ctx);
  return ctx.env.get(MERGED_VARIABLE) === '1' && result.stderr ? { ...result, stdout: result.stdoutKind ? textBytes(result.stderr) + result.stdout : result.stderr + result.stdout, stderr: '' } : result;
};

export const UTILITIES = {
  ...Object.fromEntries(CHECKSUM_COMMANDS.map((name) => [name, checksumCommand(name)])),
  ...SYSTEM_COMMANDS,
  awk: awkCommand,
  gawk: awkCommand,
  mawk: awkCommand,
  cat: catCommand,
  cp: cpCommand,
  diff: diffCommand,
  jq: jqCommand,
  du: duCommand,
  mv: mvCommand,
  rm: rmCommand,
  chmod: chmodCommand,
  tee: teeCommand,
  cut: cutCommand,
  paste: pasteCommand,
  comm: commCommand,
  join: joinCommand,
  wc: wcCommand,
  nl: nlCommand,
  fold: foldCommand,
  expand: expandCommand,
  unexpand: unexpandCommand,
  rev: revCommand,
  strings: stringsCommand,
  seq: seqCommand,
  split: splitCommand,
  tr: trCommand,
  mkdir: mkdirCommand,
  rmdir: rmdirCommand,
  base64: basencCommand('base64'),
  basename: basenameCommand,
  dirname: dirnameCommand,
  cksum: cksumCommand,
  sum: sumCommand,
  sed: errorsFirst(sedCommand),
  sort: sortCommand,
  shuf: shufCommand,
  uniq: uniqCommand,
  tac: tacCommand,
  head: headCommand,
  tail: tailCommand,
  fmt: errorsFirst(fmtCommand),
  tsort: tsortCommand,
  csplit: errorsFirst(csplitCommand),
  basenc: basencCommand('basenc'),
  base32: basencCommand('base32'),
  env: envCommand,
  history: historyCommand,
  envsubst: envsubstCommand,
  iconv: iconvCommand,
  factor: errorsFirst(factorCommand),
  numfmt: errorsFirst(numfmtCommand),
  truncate: truncateCommand,
  install: installCommand,
  link: linkCommand,
  ln: lnCommand,
  ls: lsCommand,
  dir: dirCommand,
  vdir: vdirCommand,
  sync: syncCommand,
  chown: ownerCommand('chown'),
  chgrp: ownerCommand('chgrp'),
  df: errorsFirst(dfCommand),
  free: freeCommand,
  nice: niceCommand,
  ionice: ioniceCommand,
  setsid: setsidCommand,
  stdbuf: stdbufCommand,
  find: findCommand,
  flock: flockCommand,
  less: pagerCommand('less'),
  more: pagerCommand('more'),
  getopt: errorsFirst(getoptCommand),
  echo: echoCommand,
  printf: printfCommand,
  grep: grepCommand(),
  egrep: grepCommand('extended'),
  fgrep: grepCommand('fixed'),
  hexdump: hexdumpCommand('hexdump'),
  hd: hexdumpCommand('hd'),
  gzip: gzipCommand('gzip'),
  gunzip: gzipCommand('gunzip'),
  zcat: gzipCommand('zcat'),
  zip: zipCommand,
  unzip: unzipCommand,
  xargs: xargsCommand,
};

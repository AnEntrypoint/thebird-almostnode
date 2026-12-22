import { decodeBytes, encodeText } from './byte-text.js';
import { OutputLimit, ReaderLeft, runJq } from './jq-engine.js';
import { asStdin, fileBytes, stdinBytes } from './shell-bytes.js';
import { failed } from './shell-options.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { infoOf, pathOf } from './shell-paths.js';
import { readerOf } from './shell-reader.js';

const MOST_OUTPUT = 64 * 1024 * 1024;
const LONGEST_PATH = 4096;
const ABORTED = 134;
const PIPE_CLOSED = 141;
const MUSL_REASONS = { 'Filename too long': 'File name too long', 'Symbolic link loop': 'Too many levels of symbolic links' };
const worded = (text) => text.replace(/(?<=^jq: error: Could not open .*: )(?:Filename too long|Symbolic link loop)$/gm, (reason) => MUSL_REASONS[reason]);
const STREAMS = new Set(['/dev/stdin', '/dev/stdout', '/dev/stderr', '/dev/null']);

const pageOnly = async (args, ctx) => {
  const extras = [];
  for (const arg of args) {
    if (!arg.startsWith('/') || arg.length > LONGEST_PATH) continue;
    const path = pathOf(ctx, arg);
    if (STREAMS.has(path) || infoOf(path)) continue;
    const { bytes } = await fileBytes(path, ctx);
    if (bytes) extras.push([path, bytes]);
  }
  return extras;
};

export const jqCommand = async (args, ctx) => {
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const environment = Object.fromEntries(Object.entries(ctx.exportedEnv ?? {}).filter(([name]) => !name.startsWith('__thebird_')));
  const limit = Math.min(ctx.limits?.maxOutputSize ?? MOST_OUTPUT, MOST_OUTPUT);
  let ran;
  try {
    ran = await runJq({ args, input: () => stdinBytes(ctx.stdin ?? ''), extras: await pageOnly(args, ctx), cwd: ctx.cwd, environment, merged, limit, reader: readerOf(ctx) });
  } catch (error) {
    return failed(`jq: ${error.message}\n`, 2);
  }
  const { status, failure, taken, output, errors } = ran;
  if (failure instanceof ReaderLeft) return { stdout: asStdin(output), stdoutKind: 'bytes', stderr: worded(decodeBytes(errors)), exitCode: PIPE_CLOSED, internalStdinConsumed: taken };
  const why = failure === null || /^Aborted/.test(failure.message) ? '' : `jq: error: ${failure instanceof OutputLimit ? failure.message : 'the values are nested too deeply for the in-page jq'}\n`;
  const extra = asStdin(encodeText(why));
  const stdout = merged ? worded(asStdin(output)) + extra : asStdin(output);
  return {
    stdout,
    stdoutKind: 'bytes',
    stderr: worded(decodeBytes(errors)) + (merged ? '' : why),
    exitCode: status ?? (failure instanceof OutputLimit ? 2 : ABORTED),
    internalStdinConsumed: taken,
  };
};

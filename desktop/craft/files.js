import { KW } from 'unkernel-page/kw.ts';

const MOST = 2 ** 31 - 1;
const CHANGED = 9;
const LIST = 'find "$1" -name node_modules -prune -o -name ".*" -prune -o -type f -print | sort';
const LOCATE = 'cd -- "$1" && f=$(readlink -e -- "$2") && [ -f "$f" ] && printf %s "$f"';
const STAMP = 'stat -c "%s %.Y" -- "$1"';
const READ = `${STAMP} && cat -- "$1"`;
const WRITE = `set -e
now=$(${STAMP} 2>/dev/null || true)
[ "$2" = any ] || [ "$now" = "$2" ] || exit ${CHANGED}
fresh=$(mktemp -- "$1.XXXXXX")
trap 'rm -f -- "$fresh"' EXIT
cat > "$fresh"
[ "$(stat -c %s -- "$fresh")" = "$3" ]
if [ -n "$now" ]; then chmod --reference="$1" -- "$fresh"; else chmod 644 -- "$fresh"; fi
mv -- "$fresh" "$1"
${STAMP}`;

const decode = (bytes) => new TextDecoder().decode(bytes).trim();
const shell = (script, args, input) => KW.vm.exec('sh', ['-c', script, 'craft', ...args], { encoding: 'buffer', maxBuffer: MOST, input });
const failure = (path, { stderr }) => new Error(decode(stderr) || `${path} could not be used`);

export const locate = async (path, folder = '/') => {
  const { exitCode, stdout } = await shell(LOCATE, [folder, path]);
  return exitCode === 0 ? decode(stdout) : undefined;
};

export const list = async (folder) => decode((await shell(LIST, [folder])).stdout).split('\n').filter(Boolean);

export const accepts = ({ accept }, path) => accept === '' || accept.split(',').some((ending) => path.toLowerCase().endsWith(ending.trim()));

export const stampOf = async (path) => decode((await shell(STAMP, [path])).stdout);

export const read = async (path) => {
  const result = await shell(READ, [path]);
  if (result.exitCode !== 0) throw failure(path, result);
  const { stdout } = result;
  const at = stdout.indexOf(10);
  return { stamp: decode(stdout.subarray(0, at)), bytes: stdout.slice(at + 1) };
};

export const write = async (path, bytes, stamp = 'any') => {
  const result = await shell(WRITE, [path, stamp, String(bytes.length)], bytes);
  if (result.exitCode === CHANGED) return undefined;
  if (result.exitCode !== 0) throw failure(path, result);
  return decode(result.stdout);
};

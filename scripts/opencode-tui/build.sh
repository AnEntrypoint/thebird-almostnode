#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=$(realpath -m "$1")
pinned() { node -p 'require(process.argv[1])[process.argv[2]]' "$here/source.json" "$1"; }
version=$(node -p 'require(process.argv[1]).dependencies["@opencode/sdk"]' "$here/../../desktop/opencode/package.json")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

git clone --quiet --depth 1 --branch "v$version" https://github.com/anomalyco/opencode.git "$work/opencode"
[ "$(git -C "$work/opencode" rev-parse HEAD)" = "$(pinned commit)" ] || { echo "v$version of opencode is not the commit in scripts/opencode-tui/source.json" >&2; exit 1; }
npm install --prefix "$work/bun" --no-audit --no-fund "bun@$(pinned bun)"
bun=$work/bun/node_modules/.bin/bun
cp "$here/entry.js" "$work/opencode/packages/cli/src/thebird-tui.js"
cp "$here/build.js" "$work/opencode/packages/cli/thebird-build.js"
(cd "$work/opencode" && "$bun" install --frozen-lockfile --ignore-scripts)
opentui=$(node -p 'require(process.argv[1]).version' "$work/opencode/packages/tui/node_modules/@opentui/core/package.json")
: > "$work/base"
parts=()
for part in "@oven/bun-linux-aarch64 $(pinned bun) package/bin/bun" "@opentui/core-linux-arm64 $opentui package/libopentui.so"; do
  read -r package release member <<< "$part"
  listed=$(cd "$work" && npm pack --json "$package@$release")
  tar -xzOf "$work/$(node -p 'JSON.parse(process.argv[1])[0].filename' "$listed")" "$member" >> "$work/base"
  parts+=("$package/$release $member $(node -p 'JSON.parse(process.argv[1])[0].size' "$listed")")
done
(cd "$work/opencode/packages/cli" && "$bun" thebird-build.js "$version" "$work/opencode-tui")
node -e '
const { readFileSync, writeFileSync } = require("node:fs");
const file = process.argv[1];
const program = readFileSync(file);
for (const query of ["\x1bP+q4d73\x1b\\", "\x1bP+q524742\x1b\\\x1bP+q5463\x1b\\"]) {
  const at = program.indexOf(query, 0, "latin1");
  if (at < 0) throw new Error("the terminal interface no longer holds a query that this build silences");
  program.write("\x1b[" + "0".repeat(query.length - 3) + "m", at, "latin1");
}
writeFileSync(file, program);
' "$work/opencode-tui"

"$here/smoke.sh" "$work/opencode-tui"
mkdir -p "$out"
zstd -19 -T0 --long=28 --quiet --force --patch-from="$work/base" "$work/opencode-tui" -o "$out/opencode.patch.zst"
zstd -d --long=31 --quiet --patch-from="$work/base" "$out/opencode.patch.zst" -o "$work/again"
cmp "$work/again" "$work/opencode-tui"
node -e '
const [file, version, base, program, patch, ...parts] = process.argv.slice(1);
const { createHash } = require("node:crypto");
const { readFileSync, statSync, writeFileSync } = require("node:fs");
const each = parts.map((part) => part.split(" "));
const size = statSync(program).size;
const sha256 = createHash("sha256").update(readFileSync(program)).digest("hex");
const download = each.reduce((sum, [, , packed]) => sum + Number(packed), statSync(patch).size);
writeFileSync(file, JSON.stringify({ version, base: each.map(([name, member]) => [name, member]), size, sha256, download, needs: size + statSync(base).size }));
' "$out/tui.json" "$version" "$work/base" "$work/opencode-tui" "$out/opencode.patch.zst" "${parts[@]}"
(cd "$out" && sha256sum opencode.patch.zst tui.json > SHA256SUMS)
ls -l "$work/opencode-tui" "$out/opencode.patch.zst"
cat "$out/tui.json"

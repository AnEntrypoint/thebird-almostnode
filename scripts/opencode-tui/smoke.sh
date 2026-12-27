#!/usr/bin/env bash
set -euo pipefail
tui=$(realpath "$1")
here=$(cd "$(dirname "$0")" && pwd)
version=$(node -p 'require(process.argv[1]).dependencies["@opencode/sdk"]' "$here/../../desktop/opencode/package.json")
work=$(mktemp -d)
server=
trap '[ -z "$server" ] || kill "$server"; rm -rf "$work"' EXIT
npm install --prefix "$work/opencode" --no-audit --no-fund "@opencode/cli-linux-$(node -p process.arch)@$version"
export HOME=$work OPENCODE_PASSWORD=smoke
cd "$work"
"$work/opencode/node_modules/@opencode/cli-linux-$(node -p process.arch)/bin/opencode" serve --port 41965 > serve.log 2>&1 &
server=$!
for _ in $(seq 100); do curl -fs -o /dev/null -u opencode:smoke http://127.0.0.1:41965/api/server && break; sleep 0.2; done
timeout 40 script -qfec "stty cols 120 rows 36; timeout 20 $tui --server http://127.0.0.1:41965" /dev/null > screen.raw < <(sleep 25) || true
sed -E 's/\x1b\[[0-9;?<>=$]*[a-zA-Z~]//g' screen.raw | tr -d '[:space:]' | grep -aF 'Askanything' > /dev/null || { tail -c 2000 screen.raw; cat serve.log; echo 'the terminal interface did not draw' >&2; exit 1; }
! grep -aqF "$(printf '\033P+q')" screen.raw || { echo 'the terminal interface asks a query that the terminal of the page prints' >&2; exit 1; }
echo 'the terminal interface drew its first screen'

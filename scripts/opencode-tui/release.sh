#!/usr/bin/env bash
set -euo pipefail

key=$(node --input-type=module -e "import { tuiKey } from './src/opencode-tui.js'; console.log(tuiKey())")
tag=opencode-tui-$key
files=.thebird/opencode-tui/$key
if [ "$1" = publish ]; then
  gh release delete "$tag" --yes 2> /dev/null || true
  gh release create "$tag" "$files/opencode.patch.zst" "$files/tui.json" "$files/SHA256SUMS" --prerelease --latest=false --target "$(git rev-parse HEAD)" --title "opencode terminal interface $key" --notes "The terminal interface of https://github.com/anomalyco/opencode (MIT), compiled ahead of time for linux arm64 by scripts/opencode-tui/build.sh. It only attaches to a server with --server."
elif curl -fsL -o /dev/null "https://github.com/$GITHUB_REPOSITORY/releases/download/$tag/SHA256SUMS"; then
  echo "$tag is released"
else
  bash scripts/opencode-tui/build.sh "$files"
  echo "built=$key" >> "$GITHUB_OUTPUT"
fi

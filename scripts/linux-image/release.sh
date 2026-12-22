#!/usr/bin/env bash
set -euo pipefail

key=$(node --input-type=module -e "import { imageKey } from './src/linux-image.js'; console.log(imageKey())")
tag=linux-image-$key
if curl -fsL -o /dev/null "https://github.com/$GITHUB_REPOSITORY/releases/download/$tag/image.json"; then
  echo "$tag is released"
elif [ "$1" = build ]; then
  python3 -m pip install --quiet --target .thebird/zig ziglang==0.16.0
  ZIG=$PWD/.thebird/zig/ziglang/zig node scripts/linux-image/build.mjs
  echo "built=$key" >> "$GITHUB_OUTPUT"
else
  gh release delete "$tag" --yes 2> /dev/null || true
  gh release create "$tag" ".thebird/linux/$key/"* --prerelease --latest=false --target "$(git rev-parse HEAD)" --title "Linux image $key" --notes "The Debian image of the page, built by scripts/linux-image/build.mjs. packages.list names every package and its version; image.json names the unkernel release it is made with."
fi

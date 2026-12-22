#!/usr/bin/env bash
set -euo pipefail

key=$(node scripts/linux-image/build.mjs --key)
tag=linux-image-$key
if gh release view "$tag" >/dev/null 2>&1; then
  echo "$tag is released"
  exit 0
fi
python3 -m pip install --quiet --target .thebird/zig ziglang==0.16.0
ZIG=$PWD/.thebird/zig/ziglang/zig node scripts/linux-image/build.mjs
gh release create "$tag" ".thebird/linux/$key/"* --prerelease --latest=false --target "$(git rev-parse HEAD)" --title "Linux image $key" --notes "The Debian image of the page, built by scripts/linux-image/build.mjs. packages.list names every package and its version; image.json names the unkernel release it is made with."

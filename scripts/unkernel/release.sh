#!/usr/bin/env bash
set -euo pipefail

read -r commit key < <(node src/unkernel.js)
tag=unkernel-$key
files=.thebird/unkernel-package/$key
if curl -fsL -o /dev/null "https://github.com/$GITHUB_REPOSITORY/releases/download/$tag/SHA256SUMS"; then
  echo "$tag is released"
elif [ "$1" = publish ]; then
  gh release delete "$tag" --yes 2> /dev/null || true
  gh release create "$tag" "$files/unkernel.tgz" "$files/distros.json" "$files/debian.erofs" "$files/SHA256SUMS" --prerelease --latest=false --target "$(git rev-parse HEAD)" --title "unkernel ${commit:0:7}" --notes "Built by scripts/unkernel/build.sh, unchanged, from https://github.com/pithings/unkernel/tree/$commit, which holds the source and the patches of the Linux kernel inside."
else
  echo "build=$key" >> "$GITHUB_OUTPUT"
fi

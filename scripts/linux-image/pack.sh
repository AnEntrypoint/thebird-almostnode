#!/usr/bin/env bash
set -euo pipefail
tar=$1 id=$2 epoch=$3
. guest/lib/env.sh
. guest/lib/image.sh
mkdir -p "$distro_out"
out="$distro_out/debian.erofs"
uuid=$(printf '%s' "$id" | sha256sum | sed -E 's/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*/\1-\2-4\3-8\4-\5/')
bin=$(guest/tools/erofs-utils.sh)
awk '!seen[$0]++' guest/distro/debian/boot-files "$KW_DISTRO_DIR/restore-files" > "$KW_DISTRO_DIR/boot-files"
python3 -I guest/tools/mktree.py --first "$KW_DISTRO_DIR/window-files" "$tar" "$tar.ordered"
mv "$tar.ordered" "$tar"
mzblocks=0
distro_erofs debian "$tar" "$uuid" "$epoch" "$bin"
distro_hint "$out.tmp" debian "$id" "$bin" "$distro_out/debian.boot" "$mzblocks" "$distro_out/debian.warm"
"$bin/fsck.erofs" "$out.tmp" > /dev/null
mv "$out.tmp" "$out"

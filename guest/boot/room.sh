#!/bin/sh
set -eu
cd /sys/fs/ext4/wd*
kept=4096
if [ -n "$ROOM" ]; then
  beyond=$(($(stat -f -c %f /data) + $(cat delayed_allocation_blocks) - ROOM / 4096))
  [ "$beyond" -lt "$kept" ] || kept=$beyond
fi
echo "$kept" > reserved_clusters

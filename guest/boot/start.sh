#!/bin/bash
set -eu
program=$1
state=/run/thebird/$(basename "$(dirname "$program")")
until [ -e /run/thebird/booted ]; do sleep 0.2; done
exec 9> "$state.lock"
flock -n 9 || exit 0
setsid bash -c 'runuser -u user -- bash -lc "exec \"\$0\"" "$0" 9>&-; exit' "$program" > "$state.log" 2>&1 < /dev/null &

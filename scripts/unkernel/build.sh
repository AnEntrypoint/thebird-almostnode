#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
read -r commit key < <(node "$root/src/unkernel.js")
source=${UNKERNEL_WORK:-$root/.thebird/unkernel-build}/unkernel
out=$root/.thebird/unkernel-package/$key
bundle=vendor/build/bundle/unkernel.wasm
export KW_RELEASE=1

checkout() {
  mkdir -p "$source"
  [ -d "$source/.git" ] || git -C "$source" init -q
  git -C "$source" fetch -q --depth 1 https://github.com/pithings/unkernel "$commit"
  git -C "$source" checkout -q --force --detach FETCH_HEAD
}

toolchain() {
  [ -x vendor/toolchain/bin/wasm-ld ] || kernel/build.sh toolchain
}

kernel() {
  kernel/build.sh kernel
}

smp() {
  kernel/build.sh smp
}

base() {
  corepack pnpm install --frozen-lockfile
  KW_SMP=1 kernel/build.sh datadisk
  KW_SMP=1 kernel/build.sh base
}

distro() {
  kernel/build.sh distro debian 2>&1 | tee distro.log
  ! grep -q 'has no apt cache' distro.log
}

smoke() {
  local cpus
  for cpus in 1 2; do
    node js/cli.ts --timeout 900 --smp "$cpus" --kernel "$bundle" --initrd base-test --append 'console=hvc0 rdinit=/usr/bin/kwtest' < /dev/null | tee kwtest.log
    grep -q 'kwtest: 0 failure(s)' kwtest.log
  done
}

renderers() {
  gl/wasm/build.sh
  rustup target add wasm32-unknown-unknown
  vk/build.sh naga
}

package() {
  local version
  version=$(git show HEAD:package.json | node -p 'JSON.parse(require("node:fs").readFileSync(0)).version')
  npm pkg set version="$version-$(TZ=UTC git log -1 --format=%cd --date=format-local:%y%m%d)-${commit:0:7}"
  corepack pnpm build
  mkdir -p "$out"
  mv "$out/$(npm pack --pack-destination "$out" | tail -1)" "$out/unkernel.tgz"
  cp vendor/build/distro/distros.json vendor/build/distro/debian.erofs "$out/"
  (cd "$out" && sha256sum unkernel.tgz distros.json debian.erofs > SHA256SUMS && cat SHA256SUMS)
}

[ $# -gt 0 ] || set -- checkout toolchain kernel smp base distro smoke renderers package
for stage; do
  echo "== $stage"
  [ "$stage" = checkout ] || cd "$source"
  "$stage"
done

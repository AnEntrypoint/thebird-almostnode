#!/bin/bash
set -eu
[ "${1:-}" = alone ] || exec flock -o /run/thebird.lock bash "$0" alone
here=/opt/thebird
state=/run/thebird

page_network() {
  [ ! -e /run/netns/page ] || ip netns delete page
  ip netns add page
  ip link add eth0 type veth peer name eth0 netns page
  ip address add 10.0.2.15/24 dev eth0
  sysctl -qw net.ipv4.neigh.eth0.mcast_solicit=300 net.ipv4.neigh.eth0.retrans_time_ms=200
  ip link set eth0 up
  ip route add default via 10.0.2.2
  ip -n page address add 10.0.2.2/24 dev eth0
  ip -n page link set lo up
  ip -n page route add local default dev lo table main
  ip netns exec page nft 'table ip page { chain in { type nat hook prerouting priority dstnat; tcp dport != { 80, 443 } dnat to 10.0.2.2:80; }; }'
  mount --bind /usr/local/share/ca-certificates/thebird.crt /etc/ssl/certs/ca-certificates.crt
  printf '%s\n' 'nameserver 10.0.2.2' 'options timeout:10 attempts:5' > "$state/resolv.conf"
  ln -sf "$state/resolv.conf" /etc/resolv.conf
  ln -sf "$here/git-github/git.cnf" "$state/git.cnf"
  git config --system --get-all include.path "^$state/git.cnf$" > "$state/included" || git config --system --add include.path "$state/git.cnf"
  touch "$state/page-network"
  setsid -f ip netns exec page bash -c 'while :; do node "$0"; sleep 1; done' "$here/network/network.js" > "$state/network.log" 2>&1 < /dev/null
}

install -d -o user -g user "$state"
echo "${SANDBOX:-default}" > "$state/sandbox"
ln -sf "$here"/*/bin/* /usr/local/bin/
ln -sf "$here"/*/profile.d/* /etc/profile.d/
"$here/agents/retire" /home/user /root
[ "${NETWORK:-}" != page ] || [ -e "$state/page-network" ] || page_network

[ ! -e "$state/booted" ] || exit 0
touch "$state/booted"
for run in "$here"/*/run; do
  [ ! -x "$run" ] || "$here/boot/start.sh" "$run"
done

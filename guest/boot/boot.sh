#!/bin/bash
set -eu
here=/opt/thebird
kept=/var/lib/thebird
state=/run/thebird

certificates() {
  install -d -m 700 "$kept"
  openssl genpkey -quiet -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$kept/ca.key"
  openssl genpkey -quiet -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$kept/site.key"
  openssl req -x509 -key "$kept/ca.key" -days 36500 -subj '/CN=thebird page network' -addext 'keyUsage=critical,keyCertSign,cRLSign' -out "$kept/ca.crt.new"
  install -m 644 "$kept/ca.crt.new" /usr/local/share/ca-certificates/thebird.new
  mv /usr/local/share/ca-certificates/thebird.new /usr/local/share/ca-certificates/thebird.crt
  cat "$kept/ca.crt.new" >> /etc/ssl/certs/ca-certificates.crt
  ln -sf /usr/local/share/ca-certificates/thebird.crt "/etc/ssl/certs/$(openssl x509 -hash -noout -in "$kept/ca.crt.new").0"
  mv "$kept/ca.crt.new" "$kept/ca.crt"
}

page_network() {
  [ -s "$kept/ca.crt" ] || certificates
  ip netns add page
  ip link add eth0 type veth peer name eth0 netns page
  ip address add 10.0.2.15/24 dev eth0
  ip link set eth0 up
  ip route add default via 10.0.2.2
  ip -n page address add 10.0.2.2/24 dev eth0
  ip -n page link set lo up
  ip -n page route add local default dev lo table main
  ip netns exec page nft 'table ip page { chain in { type nat hook prerouting priority dstnat; tcp dport != { 80, 443 } dnat to 10.0.2.2:80; }; }'
  rm -f /etc/resolv.conf
  echo 'nameserver 10.0.2.2' > /etc/resolv.conf
  touch "$state/page-network"
}

install -d -o user -g user "$state"
echo "${SANDBOX:-default}" > "$state/sandbox"
[ "${NETWORK:-}" != page ] || [ -e "$state/page-network" ] || page_network

[ ! -e "$state/booted" ] || exit 0
ln -sf "$here"/*/bin/* /usr/local/bin/
touch "$state/booted"
for run in "$here"/*/run; do
  [ ! -x "$run" ] || "$here/boot/start.sh" "$run"
done

#!/bin/bash
set -eu
kept=/var/lib/thebird

mkdir -p /workspace
if mountpoint -q /data; then
  mkdir -p /data/workspace
  mount --bind /data/workspace /workspace
fi
if [ -d /run/thebird-old/workspace ]; then
  cp -a --update=none /run/thebird-old/workspace/. /workspace/
fi
chown user:user /workspace

ln -sf /run/thebird/linux/guest/desktop.sh /usr/local/bin/desktop
/usr/lib/kw/bin/wland --boot

[ "${NETWORK:-}" = page ] || exit 0

if [ ! -s "$kept/ca.crt" ]; then
  install -d -m 700 "$kept"
  openssl genpkey -quiet -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$kept/ca.key"
  openssl genpkey -quiet -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$kept/site.key"
  openssl req -x509 -key "$kept/ca.key" -days 36500 -subj '/CN=thebird page network' -addext 'keyUsage=critical,keyCertSign,cRLSign' -out "$kept/ca.crt.new"
  install -D -m 644 "$kept/ca.crt.new" /usr/local/share/ca-certificates/thebird.crt
  cat "$kept/ca.crt.new" >> /etc/ssl/certs/ca-certificates.crt
  ln -sf /usr/local/share/ca-certificates/thebird.crt "/etc/ssl/certs/$(openssl x509 -hash -noout -in "$kept/ca.crt.new").0"
  mv "$kept/ca.crt.new" "$kept/ca.crt"
fi

ip netns add page
ip link add eth0 type veth peer name eth0 netns page
ip address add 10.0.2.15/24 dev eth0
ip link set eth0 up
ip route add default via 10.0.2.2
ip -n page address add 10.0.2.2/24 dev eth0
ip -n page link set lo up
ip -n page route add local default dev lo table main
rm -f /etc/resolv.conf
echo 'nameserver 10.0.2.2' > /etc/resolv.conf

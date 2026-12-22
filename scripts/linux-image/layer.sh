#!/bin/bash
set -euo pipefail
share=/run/thebird-build
. "$share/settings"
upper=/run/kw-lower/kw/tmp/upper
layer=/run/kw-lower/kw/tmp/layer
image=/mnt/image
merged=/mnt/merged
[ -d "$upper" ]

policy=/usr/sbin/policy-rc.d
printf '#!/bin/sh\nexit 101\n' > "$policy"
chmod 755 "$policy"
touch /run/stamp
sleep 1

apt-get install -y -q --no-install-recommends $PACKAGES
curl -fsS "http://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-arm64.tar.xz" -o /tmp/node.tar.xz
echo "$NODE_SHA256  /tmp/node.tar.xz" | sha256sum -c -
tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 --no-same-owner --exclude='*/include' --exclude='*/share' --exclude='*/CHANGELOG.md' --exclude='*/README.md'
install -D -m 644 /usr/local/LICENSE /usr/share/doc/nodejs/copyright
rm /usr/local/LICENSE
printf 'update-notifier=false\nfund=false\naudit=false\n' | install -D -m 644 /dev/stdin /usr/local/etc/npmrc
printf '[global]\nbreak-system-packages = true\ndisable-pip-version-check = true\nroot-user-action = ignore\n' > /etc/pip.conf
printf 'Defaults env_keep += "NODE_EXTRA_CA_CERTS REQUESTS_CA_BUNDLE SSL_CERT_FILE"\n' | install -m 440 /dev/stdin /etc/sudoers.d/thebird
install -d -o user -g user /var/cache/node
sudo -u user env HOME=/tmp/warm NODE_COMPILE_CACHE=/var/cache/node npm install --registry http://registry.npmjs.org --prefix /tmp/warm ms
update-rc.d ssh disable 2>/dev/null || true
rm -f "$policy"
echo "$IMAGE_ID" > /usr/lib/kw-image

cd "$upper"
find . -mindepth 1 ! -type d ! -cnewer /run/stamp > /run/untouched
find var/log var/cache/apt var/cache/ldconfig var/lib/dbus etc/machine-id usr/sbin/policy-rc.d ! -type d >> /run/untouched 2> /dev/null || true
cp -a --link "$upper" "$layer"
cd "$layer"
xargs -d '\n' rm -f -- < /run/untouched
mkdir -p "$image" "$merged"
mount -t erofs -o ro /dev/wda "$image"
mount -t overlay overlay -o "lowerdir=$layer:$image" "$merged"
cd "$merged"
tar -cf "$share/root.tar" --sort=name --numeric-owner --mtime="@$EPOCH" --clamp-mtime .
dpkg-query -W -f '${Package} ${Version}\n' > "$share/packages.list"
sync

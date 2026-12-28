#!/bin/bash
set -euo pipefail
share=/run/thebird-build
lib=/usr/lib/aarch64-linux-gnu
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
fetch() {
  curl -fsS "$1" -o "$2"
  echo "$3  $2" | sha256sum -c -
}
fetch "http://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-arm64.tar.xz" /tmp/node.tar.xz "$NODE_SHA256"
tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 --no-same-owner --exclude='*/share' --exclude='*/CHANGELOG.md' --exclude='*/README.md'
install -D -m 644 /usr/local/LICENSE /usr/share/doc/nodejs/copyright
rm /usr/local/LICENSE
strip /usr/local/bin/node
rm /usr/bin/*lto-dump*
iostream=$(echo /usr/include/c++/*/iostream)
mkdir "$iostream.gch"
for standard in gnu++17 c++17 c++20; do
  g++ -std=$standard -x c++-header "$iostream" -o "$iostream.gch/$standard" &
  g++ -std=$standard -O2 -x c++-header "$iostream" -o "$iostream.gch/$standard-O2"
  wait $!
done
printf 'update-notifier=false\nfund=false\naudit=false\n' | install -D -m 644 /dev/stdin /usr/local/etc/npmrc
printf '[global]\nbreak-system-packages = true\ndisable-pip-version-check = true\nroot-user-action = ignore\n' > /etc/pip.conf
fetch "$UV_URL" "/tmp/${UV_URL##*/}" "$UV_SHA256"
pip install --no-index --no-compile "/tmp/${UV_URL##*/}"
wheel=$(echo /usr/share/python-wheels/pip-*.whl)
python3 -m venv --without-pip /tmp/pip
pip --python /tmp/pip/bin/python3 install --no-index --no-compile --find-links "${wheel%/*}" pip
mkdir -p "${wheel%.whl}/bin"
mv /tmp/pip/bin/pip* "${wheel%.whl}/bin"
mv /tmp/pip/lib/python3.*/site-packages "${wheel%.whl}"
ensurepip=$(python3 -c 'import ensurepip; print(ensurepip.__path__[0])')/__main__.py
dpkg-divert --local --rename --divert "${ensurepip%.py}.debian.py" "$ensurepip"
install -m 644 "$share/ensurepip.py" "$ensurepip"
printf 'python-downloads = "manual"\nlink-mode = "copy"\n[pip]\nbreak-system-packages = true\n' | install -D -m 644 /dev/stdin /etc/uv/uv.toml
printf 'Defaults env_keep += "NODE_EXTRA_CA_CERTS REQUESTS_CA_BUNDLE SSL_CERT_FILE npm_package_config_node_gyp_nodedir"\n' | install -m 440 /dev/stdin /etc/sudoers.d/thebird
npm=/usr/local/lib/node_modules/npm
compiled=("${wheel%.whl}" "$ensurepip" /usr/local/lib/python3.*/dist-packages "$npm/node_modules/node-gyp/gyp/pylib")
find "${compiled[@]}" -name '*.py' -exec touch -d "@$EPOCH" {} +
python3 -m compileall -q "${compiled[@]}"
rm /usr/lib/python3.*/config-*/libpython3*.a /usr/lib/*/libpython3*.a
cp -r $npm "$share/npm"
/run/kw/bin/npm-in-one-file > $npm/lib/all.js
install -m 644 "$share/npm-cli.cjs" $npm/lib/cli.js
printf "#!/usr/bin/env node\nrequire('../lib/cli.js').npx();\n" > $npm/bin/npx-cli.js
node -e "
  const { readFileSync, writeFileSync } = require('node:fs');
  const { setFlagsFromString } = require('node:v8');
  const { Script } = require('node:vm');
  setFlagsFromString('--no-lazy');
  const script = new Script(readFileSync('$npm/lib/all.js', 'latin1'), { filename: '$npm/lib/all.js' });
  setFlagsFromString('--lazy');
  writeFileSync('$npm/lib/all.bin', script.createCachedData());
"
install -d -o user -g user /var/cache/node
install -D -m 644 /dev/null /usr/local/share/ca-certificates/thebird.crt
install -d -o user -g user /workspace
cat > /etc/profile.d/thebird.sh << 'END'
export LANG=C.UTF-8 COLORTERM=truecolor BROWSER=open THEBIRD=1
export NODE_COMPILE_CACHE=/var/cache/node NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/thebird.crt npm_package_config_node_gyp_nodedir=/usr/local
export REQUESTS_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt PIP_NO_COMPILE=0
[ "$PWD" != "$HOME" ] || cd /workspace
END
gcc -shared -fPIC -Os -s -o $lib/mousepad/menus.so "$share/mousepad-menus.c"
printf '#!/bin/sh\nLD_PRELOAD=%s exec /usr/bin/mousepad "$@"\n' $lib/mousepad/menus.so | install -m 755 /dev/stdin /usr/local/bin/mousepad
rm /etc/apt/apt.conf.d/70debconf
cat > /etc/apt/apt.conf.d/71thebird << 'END'
Acquire::CompressionTypes::Order { "gz"; };
Acquire::GzipIndexes "false";
END
printf '%s\n' '#!/bin/sh' '### BEGIN INIT INFO' '# Provides: workspace' '# Required-Start:' '# Required-Stop:' '# Default-Start: 2 3 4 5' '# Default-Stop:' '### END INIT INFO' \
  'mountpoint -q /data || exit 0' 'install -d -o user -g user /data/workspace' 'mount --bind /data/workspace /workspace' | install -m 755 /dev/stdin /etc/init.d/workspace
update-rc.d workspace defaults
update-rc.d rsync disable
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
files_of() {
  local program
  {
    type -P $1
    for program in $1; do ldd "$(type -P "$program")"; done | awk '$3 ~ /^\// { print $3 }'
    find -L "${@:2}" -type f
  } | xargs realpath | cut -c2- | grep -v bin/node
}
files_of 'install ip nft openssl runuser head ln mv rm touch getent true node' /usr/share/iproute2 /usr/share/licenses/unkernel /root/.bashrc /root/.profile $lib/{libcrypt.so.1,libdl.so.2,libpthread.so.0} \
  $lib/security/pam_{deny,keyinit,limits,permit,rootok,umask,unix}.so /etc/{profile.d,ssl/openssl.cnf,ssl/certs/ca-certificates.crt} > "$share/restore-files"
files_of 'startpar mountpoint mount flock grep basename dirname mkdir stty env tar zstd update-desktop-database update-mime-database dbus-daemon' /usr/lib/init/rc /usr/lib/lsb /usr/local/bin/Xwayland \
  /usr/share/{dbus-1,glib-2.0/schemas/gschemas.compiled} $lib/gio/modules /etc/{gtk-3.0/settings.ini,gtk-4.0/settings.ini,init.d,inputrc,login.defs,pam.d,security} > "$share/warm-files"
files_of '/usr/bin/mousepad thunar exo-open xfce4-mime-helper python3 gawk find xargs sort head cut tr mktemp /usr/libexec/dconf-service' /usr/local/bin/mousepad $lib/{gdk-pixbuf-2.0,gtk-3.0,mousepad,thunarx-3,xfce4/xfconf,libdav1d.so.7,libenchant-2.so.2,libexif.so.12,libgspell-1.so.3,libicuuc.so.76,librsvg-2.so.2,libsqlite3.so.0} \
  /usr/share/{X11/xkb,applications,fontconfig,fonts/truetype/dejavu,gtksourceview-4,icons/Adwaita/cursors,mime/mime.cache,xfce4/helpers} /etc/fonts /var/cache/fontconfig \
  /usr/lib/python3.*/{__pycache__,asyncio,collections,concurrent,email,http,importlib,json,lib-dynload,logging,pathlib,re,tomllib,urllib,zipfile} > "$share/window-files"
dpkg-query -W -f '${Package} ${Version}\n' > "$share/packages.list"
sync

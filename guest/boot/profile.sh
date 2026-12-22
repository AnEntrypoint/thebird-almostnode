export LANG=C.UTF-8 COLORTERM=truecolor BROWSER=open NODE_COMPILE_CACHE=/var/cache/node THEBIRD=1
if [ -e /run/thebird/page-network ]; then
  export NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/thebird.crt
  export REQUESTS_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
fi
[ "$PWD" != "$HOME" ] || cd /workspace

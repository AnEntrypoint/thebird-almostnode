const crypto = require('node:crypto');
const { readFileSync, watch } = require('node:fs');
const { syncBuiltinESMExports } = require('node:module');
const { basename, dirname } = require('node:path');
const tls = require('node:tls');

const { randomUUID } = crypto;
const fresh = () => randomUUID({ disableEntropyCache: true });
crypto.randomUUID = fresh;
Object.defineProperty(Object.getPrototypeOf(globalThis.crypto), 'randomUUID', { value: fresh });
syncBuiltinESMExports();

const certificate = process.env.NODE_EXTRA_CA_CERTS;
if (readFileSync(certificate).length === 0) {
  const watcher = watch(dirname(certificate), { persistent: false }, (_, name) => {
    if (name !== basename(certificate)) return;
    const text = readFileSync(certificate, 'utf8');
    if (!text.includes('END CERTIFICATE')) return;
    watcher.close();
    tls.setDefaultCACertificates([...tls.getCACertificates(), text]);
  });
}

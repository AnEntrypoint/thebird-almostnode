import { ValueError, cls, tup } from './core.js';
import { repr } from './format.js';

const v4 = (text) => {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  let value = 0n;
  for (const part of parts) {
    if (!/^[0-9]{1,3}$/.test(part) || (part.length > 1 && part[0] === '0') || Number(part) > 255) return null;
    value = (value << 8n) | BigInt(part);
  }
  return value;
};
const v6 = (text) => {
  const pieces = text.split('::');
  if (pieces.length > 2) return null;
  const groups = (side) => {
    if (!side) return [];
    const out = [];
    const items = side.split(':');
    for (let i = 0; i < items.length; i++) {
      if (items[i].includes('.') && i === items.length - 1) {
        const tail = v4(items[i]);
        if (tail === null) return null;
        out.push(tail >> 16n, tail & 0xffffn);
      } else if (/^[0-9a-fA-F]{1,4}$/.test(items[i])) out.push(BigInt(`0x${items[i]}`));
      else return null;
    }
    return out;
  };
  const head = groups(pieces[0]);
  const tail = groups(pieces[1] ?? '');
  if (!head || !tail || (pieces.length === 2 && pieces[0].includes('.'))) return null;
  let all;
  if (pieces.length === 2) {
    if (head.length + tail.length > 7) return null;
    all = [...head, ...Array(8 - head.length - tail.length).fill(0n), ...tail];
  } else all = head;
  if (all.length !== 8) return null;
  return all.reduce((value, g) => (value << 16n) | g, 0n);
};

const network = (text) => {
  const [address, prefix] = text.split('/');
  const six = address.includes(':');
  const bits = six ? 128n : 32n;
  const value = six ? v6(address) : v4(address);
  const length = prefix === undefined ? bits : BigInt(prefix);
  if (value === null || (prefix !== undefined && !/^\d+$/.test(prefix)) || length > bits) throw new ValueError(`${repr(text)} does not appear to be an IPv4 or IPv6 network`);
  const shift = bits - length;
  return { six, value, shift, length: Number(length), head: value >> shift };
};
const inside = (net, address) => net.six === (address.version === 6) && address._ip >> net.shift === net.head;
const any = (nets, address) => nets.some((n) => inside(n, address));

const FOUR = {
  private: ['0.0.0.0/8', '10.0.0.0/8', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.0.170/31', '192.0.2.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '240.0.0.0/4', '255.255.255.255/32'].map(network),
  exceptions: ['192.0.0.9/32', '192.0.0.10/32'].map(network),
  linklocal: network('169.254.0.0/16'),
  loopback: network('127.0.0.0/8'),
  multicast: network('224.0.0.0/4'),
  shared: network('100.64.0.0/10'),
  reserved: [network('240.0.0.0/4')],
};
const SIX = {
  private: ['::1/128', '::/128', '::ffff:0.0.0.0/96', '64:ff9b:1::/48', '100::/64', '2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20', 'fc00::/7', 'fe80::/10'].map(network),
  exceptions: ['2001:1::1/128', '2001:1::2/128', '2001:3::/32', '2001:4:112::/48', '2001:20::/28', '2001:30::/28'].map(network),
  linklocal: network('fe80::/10'),
  multicast: network('ff00::/8'),
  reserved: ['::/8', '100::/8', '200::/7', '400::/6', '800::/5', '1000::/4', '4000::/3', '6000::/3', '8000::/3', 'a000::/3', 'c000::/3', 'e000::/4', 'f000::/5', 'f800::/6', 'fe00::/9'].map(network),
  sitelocal: network('fec0::/10'),
};

const dotted = (n) => [24n, 16n, 8n, 0n].map((s) => String((n >> s) & 0xffn)).join('.');
const compressed = (n) => {
  const groups = Array.from({ length: 8 }, (_, i) => ((n >> BigInt(112 - 16 * i)) & 0xffffn).toString(16));
  let best = [-1, 1];
  for (let i = 0; i < 8; i++) {
    let j = i;
    while (j < 8 && groups[j] === '0') j++;
    if (j - i > best[1]) best = [i, j - i];
  }
  if (best[0] < 0) return groups.join(':');
  return `${groups.slice(0, best[0]).join(':')}::${groups.slice(best[0] + best[1]).join(':')}`;
};

export const IPv4Address = cls(
  class IPv4Address {
    constructor(source) {
      const value = typeof source === 'bigint' ? source : typeof source === 'number' ? BigInt(source) : v4(String(source));
      if (value === null) throw new ValueError(`${repr(source)} does not appear to be an IPv4 address`);
      this._ip = value;
    }
    get version() {
      return 4;
    }
    __str__() {
      return dotted(this._ip);
    }
    __eq__(other) {
      return other?.version === 4 && other._ip === this._ip;
    }
    __hashkey__() {
      return `ip4:${this._ip}`;
    }
    __int__() {
      return Number(this._ip);
    }
    get compressed() {
      return dotted(this._ip);
    }
    get is_loopback() {
      return inside(FOUR.loopback, this);
    }
    get is_private() {
      return any(FOUR.private, this) && !any(FOUR.exceptions, this);
    }
    get is_global() {
      return !inside(FOUR.shared, this) && !this.is_private;
    }
    get is_link_local() {
      return inside(FOUR.linklocal, this);
    }
    get is_multicast() {
      return inside(FOUR.multicast, this);
    }
    get is_reserved() {
      return any(FOUR.reserved, this);
    }
    get is_unspecified() {
      return this._ip === 0n;
    }
  },
);

export const IPv6Address = cls(
  class IPv6Address {
    constructor(source) {
      let value = typeof source === 'bigint' ? source : null;
      let scope = null;
      if (typeof source !== 'bigint') {
        const text = String(source);
        const cut = text.indexOf('%');
        if (cut >= 0) {
          scope = text.slice(cut + 1);
          if (!scope || scope.includes('%')) throw new ValueError(`Invalid IPv6 address: "${text}"`);
        }
        value = v6(cut >= 0 ? text.slice(0, cut) : text);
      }
      if (value === null) throw new ValueError(`${repr(source)} does not appear to be an IPv6 address`);
      this._ip = value;
      this.scope_id = scope;
    }
    get version() {
      return 6;
    }
    __str__() {
      const mapped = this.ipv4_mapped;
      return (mapped ? `::ffff:${mapped.__str__()}` : compressed(this._ip)) + (this.scope_id ? `%${this.scope_id}` : '');
    }
    __eq__(other) {
      return other?.version === 6 && other._ip === this._ip && other.scope_id === this.scope_id;
    }
    __hashkey__() {
      return `ip6:${this._ip}%${this.scope_id}`;
    }
    get compressed() {
      return this.__str__();
    }
    get ipv4_mapped() {
      return this._ip >> 32n === 0xffffn ? new IPv4Address(this._ip & 0xffffffffn) : null;
    }
    get is_loopback() {
      const m = this.ipv4_mapped;
      return m ? m.is_loopback : this._ip === 1n;
    }
    get is_private() {
      const m = this.ipv4_mapped;
      return m ? m.is_private : any(SIX.private, this) && !any(SIX.exceptions, this);
    }
    get is_global() {
      const m = this.ipv4_mapped;
      return m ? m.is_global : !this.is_private;
    }
    get is_link_local() {
      const m = this.ipv4_mapped;
      return m ? m.is_link_local : inside(SIX.linklocal, this);
    }
    get is_multicast() {
      const m = this.ipv4_mapped;
      return m ? m.is_multicast : inside(SIX.multicast, this);
    }
    get is_reserved() {
      const m = this.ipv4_mapped;
      return m ? m.is_reserved : any(SIX.reserved, this);
    }
    get is_unspecified() {
      const m = this.ipv4_mapped;
      return m ? m.is_unspecified : this._ip === 0n;
    }
  },
);

export const ip_address = (source) => {
  const text = String(source);
  if (v4(text) !== null) return new IPv4Address(text);
  try {
    return new IPv6Address(text);
  } catch (error) {
    if (!(error instanceof ValueError)) throw error;
    throw new ValueError(`${repr(source)} does not appear to be an IPv4 or IPv6 address`);
  }
};
export const ip_network = (source) => {
  const net = network(String(source));
  if ((net.value & ((1n << net.shift) - 1n)) !== 0n) throw new ValueError(`${source} has host bits set`);
  return {
    version: net.six ? 6 : 4,
    prefixlen: net.length,
    __contains__: (address) => inside(net, address),
    __str__: () => `${net.six ? compressed(net.value) : dotted(net.value)}/${net.length}`,
    parts: tup(net.head, net.shift),
  };
};

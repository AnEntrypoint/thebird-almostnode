import { createHash } from '../shims/crypto.js';
import { abs, bytesToHex, decode, encode, formatDate, gatherInputs, parseDate, parseOpts, readBytes, complain, sleepFor, usage } from './util.js';
import { evaluateArith } from '../sh-expand.js';

const md5 = (bytes) => {
  const s = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
  const total = Math.ceil((bytes.length + 9) / 64) * 64;
  const data = new Uint8Array(total);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  const bits = bytes.length * 8;
  view.setUint32(total - 8, bits >>> 0, true);
  view.setUint32(total - 4, Math.floor(bits / 4294967296), true);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  for (let off = 0; off < total; off += 64) {
    const M = Array.from({ length: 16 }, (_, i) => view.getUint32(off + i * 4, true));
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((F << s[i]) | (F >>> (32 - s[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((w, i) => ov.setUint32(i * 4, w, true));
  return out;
};

const sha512 = (bytes) => {
  const K = [
    0x428a2f98d728ae22n, 0x7137449123ef65cdn, 0xb5c0fbcfec4d3b2fn, 0xe9b5dba58189dbbcn, 0x3956c25bf348b538n, 0x59f111f1b605d019n, 0x923f82a4af194f9bn, 0xab1c5ed5da6d8118n,
    0xd807aa98a3030242n, 0x12835b0145706fben, 0x243185be4ee4b28cn, 0x550c7dc3d5ffb4e2n, 0x72be5d74f27b896fn, 0x80deb1fe3b1696b1n, 0x9bdc06a725c71235n, 0xc19bf174cf692694n,
    0xe49b69c19ef14ad2n, 0xefbe4786384f25e3n, 0x0fc19dc68b8cd5b5n, 0x240ca1cc77ac9c65n, 0x2de92c6f592b0275n, 0x4a7484aa6ea6e483n, 0x5cb0a9dcbd41fbd4n, 0x76f988da831153b5n,
    0x983e5152ee66dfabn, 0xa831c66d2db43210n, 0xb00327c898fb213fn, 0xbf597fc7beef0ee4n, 0xc6e00bf33da88fc2n, 0xd5a79147930aa725n, 0x06ca6351e003826fn, 0x142929670a0e6e70n,
    0x27b70a8546d22ffcn, 0x2e1b21385c26c926n, 0x4d2c6dfc5ac42aedn, 0x53380d139d95b3dfn, 0x650a73548baf63den, 0x766a0abb3c77b2a8n, 0x81c2c92e47edaee6n, 0x92722c851482353bn,
    0xa2bfe8a14cf10364n, 0xa81a664bbc423001n, 0xc24b8b70d0f89791n, 0xc76c51a30654be30n, 0xd192e819d6ef5218n, 0xd69906245565a910n, 0xf40e35855771202an, 0x106aa07032bbd1b8n,
    0x19a4c116b8d2d0c8n, 0x1e376c085141ab53n, 0x2748774cdf8eeb99n, 0x34b0bcb5e19b48a8n, 0x391c0cb3c5c95a63n, 0x4ed8aa4ae3418acbn, 0x5b9cca4f7763e373n, 0x682e6ff3d6b2b8a3n,
    0x748f82ee5defb2fcn, 0x78a5636f43172f60n, 0x84c87814a1f0ab72n, 0x8cc702081a6439ecn, 0x90befffa23631e28n, 0xa4506cebde82bde9n, 0xbef9a3f7b2c67915n, 0xc67178f2e372532bn,
    0xca273eceea26619cn, 0xd186b8c721c0c207n, 0xeada7dd6cde0eb1en, 0xf57d4f7fee6ed178n, 0x06f067aa72176fban, 0x0a637dc5a2c898a6n, 0x113f9804bef90daen, 0x1b710b35131c471bn,
    0x28db77f523047d84n, 0x32caab7b40c72493n, 0x3c9ebe0a15c9bebcn, 0x431d67c49c100d4cn, 0x4cc5d4becb3e42b6n, 0x597f299cfc657e2an, 0x5fcb6fab3ad6faecn, 0x6c44198c4a475817n,
  ];
  const mask = (1n << 64n) - 1n;
  const rotr = (x, n) => ((x >> BigInt(n)) | (x << BigInt(64 - n))) & mask;
  const total = Math.ceil((bytes.length + 17) / 128) * 128;
  const data = new Uint8Array(total);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setBigUint64(total - 8, BigInt(bytes.length) * 8n);
  const h = [0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n, 0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n];
  for (let off = 0; off < total; off += 128) {
    const w = Array.from({ length: 16 }, (_, i) => view.getBigUint64(off + i * 8));
    for (let i = 16; i < 80; i++) {
      const s0 = rotr(w[i - 15], 1) ^ rotr(w[i - 15], 8) ^ (w[i - 15] >> 7n);
      const s1 = rotr(w[i - 2], 19) ^ rotr(w[i - 2], 61) ^ (w[i - 2] >> 6n);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & mask;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 80; i++) {
      const S1 = rotr(e, 14) ^ rotr(e, 18) ^ rotr(e, 41);
      const ch = (e & f) ^ (~e & mask & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) & mask;
      const S0 = rotr(a, 28) ^ rotr(a, 34) ^ rotr(a, 39);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) & mask;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) & mask;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) & mask;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => {
      h[i] = (h[i] + v) & mask;
    });
  }
  const out = new Uint8Array(64);
  const ov = new DataView(out.buffer);
  h.forEach((v, i) => ov.setBigUint64(i * 8, v));
  return out;
};

const digests = {
  md5,
  sha1: (b) => new Uint8Array(createHash('sha1').update(b).digest()),
  sha256: (b) => new Uint8Array(createHash('sha256').update(b).digest()),
  sha512,
};

const sumCommand = (algo) => async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'bctw', long: { '--check': 'c', '--binary': 'b', '--text': 't', '--quiet': 'q', '--status': 'S' } });
  if (parsed.error) return usage(ctx, `${algo}sum`, parsed.error);
  const { opts, rest } = parsed;
  const name = `${algo}sum`;
  const bytesOf = (file) => (file === '-' ? encode(ctx.stdin) : readBytes(ctx, file));
  let status = 0;
  if (opts.c) {
    const lists = rest.length ? rest : ['-'];
    let bad = 0;
    for (const listFile of lists) {
      let text;
      try {
        text = listFile === '-' ? ctx.stdin : decode(readBytes(ctx, listFile));
      } catch (error) {
        complain(ctx, name, listFile, error);
        status = 1;
        continue;
      }
      for (const line of text.split('\n')) {
        const m = /^([0-9a-fA-F]+)\s[ *](.*)$/.exec(line);
        if (!m) continue;
        let ok = false;
        try {
          ok = bytesToHex(digests[algo](bytesOf(m[2]))) === m[1].toLowerCase();
        } catch {
          ctx.stdout(`${m[2]}: FAILED open or read\n`);
          bad++;
          continue;
        }
        if (!ok) bad++;
        if (!opts.S && !(opts.q && ok)) ctx.stdout(`${m[2]}: ${ok ? 'OK' : 'FAILED'}\n`);
      }
    }
    if (bad) {
      if (!opts.S) ctx.stderr(`${name}: WARNING: ${bad} computed checksum${bad === 1 ? '' : 's'} did NOT match\n`);
      status = 1;
    }
    return status;
  }
  const files = rest.length ? rest : ['-'];
  for (const file of files) {
    try {
      ctx.stdout(`${bytesToHex(digests[algo](bytesOf(file)))}  ${file}\n`);
    } catch (error) {
      complain(ctx, name, file, error);
      status = 1;
    }
  }
  return status;
};

const date = async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'uRI', args: 'dr', long: { '--utc': 'u', '--universal': 'u', '--date': 'd:', '--iso-8601': 'I', '--rfc-2822': 'R', '--reference': 'r:' } });
  if (parsed.error) return usage(ctx, 'date', parsed.error);
  const { opts, rest } = parsed;
  let when = new Date();
  if (opts.d !== undefined) {
    const parsedDate = parseDate(String(opts.d), when);
    if (!parsedDate) {
      ctx.stderr(`date: invalid date '${opts.d}'\n`);
      return 1;
    }
    when = parsedDate;
  }
  if (opts.r !== undefined) {
    try {
      when = new Date(ctx.fs.statSync(abs(ctx, opts.r)).mtimeMs);
    } catch (error) {
      complain(ctx, 'date', opts.r, error);
      return 1;
    }
  }
  const spec = rest.find((a) => a.startsWith('+'));
  let format = '%a %b %e %H:%M:%S UTC %Y';
  if (opts.I) format = '%Y-%m-%d';
  else if (opts.R) format = '%a, %d %b %Y %H:%M:%S +0000';
  else if (spec) format = spec.slice(1);
  ctx.stdout(formatDate(when, format, true) + '\n');
  return 0;
};

const sleep = async (ctx) => {
  if (!ctx.argv.length) return usage(ctx, 'sleep', "missing operand");
  let total = 0;
  for (const arg of ctx.argv) {
    const m = /^(\d+(?:\.\d+)?|\.\d+)([smhd]?)$/.exec(arg);
    if (!m) {
      ctx.stderr(`sleep: invalid time interval '${arg}'\n`);
      return 1;
    }
    total += Number(m[1]) * { '': 1, s: 1, m: 60, h: 3600, d: 86400 }[m[2]];
  }
  try {
    await sleepFor(total * 1000, ctx.signal);
  } catch {
    return 130;
  }
  return 0;
};

const seq = async (ctx) => {
  const argv = ctx.argv.filter((a) => a !== '--');
  let sep = '\n';
  let fmt = null;
  let equal = false;
  const nums = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-s') sep = argv[++i] ?? '\n';
    else if (a.startsWith('-s') && a.length > 2 && !/^-\d/.test(a)) sep = a.slice(2);
    else if (a === '-f') fmt = argv[++i];
    else if (a === '-w') equal = true;
    else if (a.startsWith('--separator=')) sep = a.slice(12);
    else nums.push(a);
  }
  if (!nums.length || nums.length > 3) return usage(ctx, 'seq', nums.length ? `extra operand '${nums[3]}'` : "missing operand");
  const values = nums.map(Number);
  if (values.some(Number.isNaN)) {
    ctx.stderr(`seq: invalid floating point argument: '${nums[values.findIndex(Number.isNaN)]}'\n`);
    return 1;
  }
  const [first, step, last] = values.length === 1 ? [1, 1, values[0]] : values.length === 2 ? [values[0], 1, values[1]] : values;
  if (step === 0) {
    ctx.stderr("seq: invalid Zero increment value: '0'\n");
    return 1;
  }
  const decimals = Math.max(...nums.map((n) => (n.includes('.') ? n.split('.')[1].length : 0)));
  const out = [];
  const limit = 5_000_000;
  for (let v = first, k = 0; (step > 0 ? v <= last + 1e-9 : v >= last - 1e-9) && k < limit; k++, v = first + step * k) out.push(v);
  let texts = out.map((v) => v.toFixed(decimals));
  if (fmt) {
    texts = out.map((v) => fmt.replace(/%([-+ 0#]*)(\d*)(?:\.(\d+))?([efgdi])/g, (all, flags, width, prec, conv) => {
      let t = conv === 'd' || conv === 'i' ? String(Math.trunc(v)) : conv === 'f' ? v.toFixed(prec === undefined ? 6 : Number(prec)) : conv === 'e' ? v.toExponential(prec === undefined ? 6 : Number(prec)) : String(v);
      if (width) t = flags.includes('-') ? t.padEnd(Number(width)) : t.padStart(Number(width), flags.includes('0') ? '0' : ' ');
      return t;
    }).replace(/%%/g, '%'));
  } else if (equal) {
    const w = Math.max(...texts.map((t) => t.length));
    texts = texts.map((t) => (t.startsWith('-') ? '-' + t.slice(1).padStart(w - 1, '0') : t.padStart(w, '0')));
  }
  if (texts.length) ctx.stdout(texts.join(sep) + '\n');
  return 0;
};

const yes = async (ctx) => {
  const line = (ctx.argv.length ? ctx.argv.join(' ') : 'y') + '\n';
  const limit = 100000;
  const chunk = line.repeat(1000);
  for (let i = 0; i < limit / 1000; i++) {
    if (ctx.signal?.aborted) return 130;
    ctx.stdout(chunk);
  }
  return 0;
};

const exprCommand = async (ctx) => {
  const tokens = ctx.argv;
  if (!tokens.length) {
    ctx.stderr('expr: missing operand\n');
    return 2;
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const num = (v) => (typeof v === 'number' ? v : /^-?\d+$/.test(v) ? Number(v) : null);
  const truth = (v) => !(v === 0 || v === '' || v === '0');
  const fail = (message) => {
    throw Object.assign(new Error(message), { expr: true });
  };
  const orExpr = () => {
    let left = andExpr();
    while (peek() === '|') {
      pos++;
      const right = andExpr();
      left = truth(left) ? left : truth(right) ? right : 0;
    }
    return left;
  };
  const andExpr = () => {
    let left = cmpExpr();
    while (peek() === '&') {
      pos++;
      const right = cmpExpr();
      left = truth(left) && truth(right) ? left : 0;
    }
    return left;
  };
  const cmpExpr = () => {
    let left = addExpr();
    while (['=', '==', '!=', '<', '<=', '>', '>='].includes(peek())) {
      const op = tokens[pos++];
      const right = addExpr();
      const a = num(left);
      const b = num(right);
      const x = a !== null && b !== null ? a : String(left);
      const y = a !== null && b !== null ? b : String(right);
      const r = { '=': x === y, '==': x === y, '!=': x !== y, '<': x < y, '<=': x <= y, '>': x > y, '>=': x >= y }[op];
      left = r ? 1 : 0;
    }
    return left;
  };
  const addExpr = () => {
    let left = mulExpr();
    while (peek() === '+' || peek() === '-') {
      const op = tokens[pos++];
      const right = mulExpr();
      const a = num(left);
      const b = num(right);
      if (a === null || b === null) fail('non-integer argument');
      left = op === '+' ? a + b : a - b;
    }
    return left;
  };
  const mulExpr = () => {
    let left = matchExpr();
    while (['*', '/', '%'].includes(peek())) {
      const op = tokens[pos++];
      const right = matchExpr();
      const a = num(left);
      const b = num(right);
      if (a === null || b === null) fail('non-integer argument');
      if (op !== '*' && b === 0) fail('division by zero');
      left = op === '*' ? a * b : op === '/' ? Math.trunc(a / b) : a % b;
    }
    return left;
  };
  const matchExpr = () => {
    let left = primary();
    while (peek() === ':') {
      pos++;
      const pattern = String(primary());
      let re;
      try {
        re = new RegExp('^(?:' + pattern.replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/\\\{/g, '{').replace(/\\\}/g, '}').replace(/\\\|/g, '|') + ')');
      } catch {
        fail('Invalid regular expression');
      }
      const m = re.exec(String(left));
      left = m ? (m.length > 1 ? m[1] ?? '' : m[0].length) : (pattern.includes('\\(') ? '' : 0);
    }
    return left;
  };
  const primary = () => {
    const t = tokens[pos++];
    if (t === undefined) fail('syntax error: missing argument');
    if (t === '(') {
      const v = orExpr();
      if (tokens[pos++] !== ')') fail("syntax error: expecting ')'");
      return v;
    }
    if (t === 'length' && pos < tokens.length) return String(tokens[pos++]).length;
    if (t === 'substr' && pos + 2 < tokens.length + 0) {
      const s = String(tokens[pos++]);
      const p = Number(tokens[pos++]);
      const l = Number(tokens[pos++]);
      return p < 1 || l < 1 ? '' : s.substr(p - 1, l);
    }
    if (t === 'index' && pos + 1 < tokens.length + 0) {
      const s = String(tokens[pos++]);
      const chars = String(tokens[pos++]);
      for (let i = 0; i < s.length; i++) if (chars.includes(s[i])) return i + 1;
      return 0;
    }
    return /^-?\d+$/.test(t) ? Number(t) : t;
  };
  try {
    const result = orExpr();
    if (pos < tokens.length) fail('syntax error: unexpected argument ' + `'${tokens[pos]}'`);
    ctx.stdout(`${result}\n`);
    return truth(result) ? 0 : 1;
  } catch (error) {
    if (!error.expr) throw error;
    ctx.stderr(`expr: ${error.message}\n`);
    return 2;
  }
};

const printenv = async (ctx) => {
  if (!ctx.argv.length) {
    for (const [k, v] of Object.entries(ctx.env)) ctx.stdout(`${k}=${v}\n`);
    return 0;
  }
  let status = 0;
  for (const name of ctx.argv) {
    if (name in ctx.env) ctx.stdout(`${ctx.env[name]}\n`);
    else status = 1;
  }
  return status;
};

const base64 = async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'diw', args: 'w', long: { '--decode': 'd', '--wrap': 'w:', '--ignore-garbage': 'i' } });
  if (parsed.error) return usage(ctx, 'base64', parsed.error);
  const { opts, rest } = parsed;
  const { inputs, status } = gatherInputs(ctx, 'base64', rest.slice(0, 1), { binary: true });
  let out = 0;
  for (const input of inputs) {
    const bytes = typeof input.text === 'string' ? encode(input.text) : input.text;
    if (opts.d) {
      const clean = String(typeof input.text === 'string' ? input.text : decode(bytes)).replace(/[\s]/g, '');
      try {
        const bin = atob(clean.replace(/=+$/, ''));
        ctx.stdout(decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
      } catch {
        ctx.stderr('base64: invalid input\n');
        out = 1;
      }
    } else {
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const encoded = btoa(bin);
      const wrap = opts.w === undefined || opts.w === true ? 76 : Number(opts.w);
      if (wrap > 0) ctx.stdout((encoded.match(new RegExp(`.{1,${wrap}}`, 'g')) ?? []).join('\n') + (encoded ? '\n' : ''));
      else ctx.stdout(encoded);
    }
  }
  return status || out;
};

const od = async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'cxbdo', args: 'tANj', long: {} });
  if (parsed.error) return usage(ctx, 'od', parsed.error);
  const { opts, rest } = parsed;
  const { inputs, status } = gatherInputs(ctx, 'od', rest, { binary: true });
  const bytes = inputs.flatMap((i) => Array.from(typeof i.text === 'string' ? encode(i.text) : i.text));
  const addrFmt = opts.A === 'n' ? null : opts.A === 'd' ? 10 : opts.A === 'x' ? 16 : 8;
  const addr = (n) => (addrFmt === null ? '' : n.toString(addrFmt).padStart(7, '0'));
  const type = opts.c ? 'c' : opts.x ? 'x2' : opts.b ? 'o1' : opts.d ? 'u2' : opts.o ? 'o2' : opts.t ?? 'o2';
  const size = /\d/.test(type) ? Number(/\d+/.exec(type)[0]) : 1;
  const kind = type[0];
  const perLine = 16;
  const escapes = { 0: '\\0', 7: '\\a', 8: '\\b', 9: '\\t', 10: '\\n', 11: '\\v', 12: '\\f', 13: '\\r' };
  for (let off = 0; off < bytes.length; off += perLine) {
    const chunk = bytes.slice(off, off + perLine);
    const cells = [];
    if (kind === 'c' || (kind === 'a')) {
      for (const b of chunk) cells.push((escapes[b] ?? (b >= 32 && b < 127 ? String.fromCharCode(b) : b.toString(8).padStart(3, '0'))).padStart(4, ' '));
    } else {
      for (let i = 0; i < chunk.length; i += size) {
        let v = 0;
        for (let k = size - 1; k >= 0; k--) v = v * 256 + (chunk[i + k] ?? 0);
        const base = kind === 'x' ? 16 : kind === 'o' ? 8 : 10;
        const width = kind === 'x' ? size * 2 : kind === 'o' ? Math.ceil((size * 8) / 3) : Math.ceil(size * 2.41);
        cells.push(' ' + v.toString(base).padStart(width, kind === 'u' || kind === 'd' ? ' ' : '0'));
      }
    }
    ctx.stdout(`${addr(off)}${cells.join('')}\n`);
  }
  if (addrFmt !== null) ctx.stdout(`${addr(bytes.length)}\n`);
  return status;
};

const hexdump = async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'C', long: { '--canonical': 'C' } });
  if (parsed.error) return usage(ctx, 'hexdump', parsed.error);
  const { opts, rest } = parsed;
  const { inputs, status } = gatherInputs(ctx, 'hexdump', rest, { binary: true });
  const bytes = inputs.flatMap((i) => Array.from(typeof i.text === 'string' ? encode(i.text) : i.text));
  const hex = (n, w) => n.toString(16).padStart(w, '0');
  if (opts.C) {
    for (let off = 0; off < bytes.length; off += 16) {
      const chunk = bytes.slice(off, off + 16);
      const left = chunk.slice(0, 8).map((b) => hex(b, 2)).join(' ').padEnd(23, ' ');
      const right = chunk.slice(8).map((b) => hex(b, 2)).join(' ').padEnd(23, ' ');
      const ascii = chunk.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
      ctx.stdout(`${hex(off, 8)}  ${left}  ${right}  |${ascii}|\n`);
    }
    ctx.stdout(`${hex(bytes.length, 8)}\n`);
    return status;
  }
  for (let off = 0; off < bytes.length; off += 16) {
    const chunk = bytes.slice(off, off + 16);
    const words = [];
    for (let i = 0; i < chunk.length; i += 2) words.push(hex((chunk[i + 1] ?? 0) * 256 + chunk[i], 4));
    ctx.stdout(`${hex(off, 7)} ${words.join(' ')}\n`);
  }
  ctx.stdout(`${hex(bytes.length, 7)}\n`);
  return status;
};

const uname = async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'asnrvmpo' });
  if (parsed.error) return usage(ctx, 'uname', parsed.error);
  const { opts } = parsed;
  const parts = [];
  const all = opts.a;
  if (all || opts.s || !Object.keys(opts).length) parts.push('Linux');
  if (all || opts.n) parts.push('thebird');
  if (all || opts.r) parts.push('6.0.0-thebird');
  if (all || opts.v) parts.push('#1 SMP');
  if (all || opts.m) parts.push('x86_64');
  if (all || opts.p) parts.push('x86_64');
  if (all || opts.o) parts.push('GNU/Linux');
  ctx.stdout(parts.join(' ') + '\n');
  return 0;
};

const simple = (text) => async (ctx) => {
  ctx.stdout(typeof text === 'function' ? text(ctx) : text);
  return 0;
};

const truth = async () => 0;
const falsehood = async () => 1;

const clear = async (ctx) => {
  ctx.stdout('\x1b[H\x1b[2J\x1b[3J');
  return 0;
};

const nproc = simple('4\n');

const idCommand = async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'unGg' });
  if (parsed.error) return usage(ctx, 'id', parsed.error);
  const { opts } = parsed;
  const user = ctx.env.USER ?? 'user';
  if (opts.u) ctx.stdout('1000\n');
  else if (opts.n) ctx.stdout(`${user}\n`);
  else if (opts.g || opts.G) ctx.stdout('1000\n');
  else ctx.stdout(`uid=1000(${user}) gid=1000(${user}) groups=1000(${user})\n`);
  return 0;
};

const bc = async (ctx) => {
  const lines = ctx.stdin.split('\n').map((l) => l.trim()).filter(Boolean);
  let status = 0;
  for (const line of lines) {
    try {
      const value = evaluateArith(line.replace(/\^/g, '**'), { getVar: () => 0, setVar: () => {}, getScalar: () => '0' });
      ctx.stdout(`${value}\n`);
    } catch {
      ctx.stderr('(standard_in) 1: syntax error\n');
      status = 1;
    }
  }
  return status;
};

export const miscCommands = {
  md5sum: sumCommand('md5'),
  sha1sum: sumCommand('sha1'),
  sha256sum: sumCommand('sha256'),
  sha512sum: sumCommand('sha512'),
  date,
  sleep,
  seq,
  yes,
  expr: exprCommand,
  printenv,
  base64,
  od,
  hexdump,
  hd: hexdump,
  uname,
  whoami: simple((ctx) => `${ctx.env.USER ?? 'user'}\n`),
  hostname: simple((ctx) => `${ctx.env.HOSTNAME ?? 'thebird'}\n`),
  id: idCommand,
  clear,
  reset: clear,
  nproc,
  bc,
  tty: async (ctx) => {
    ctx.stdout('not a tty\n');
    return 1;
  },
  true: truth,
  false: falsehood,
  groups: simple((ctx) => `${ctx.env.USER ?? 'user'}\n`),
  arch: simple('x86_64\n'),
};

const ESCAPES = { n: '\n', t: '\t', r: '\r' };
const seconds = (value) => value.toFixed(6);

const VARIABLES = {
  content_type: ({ type }) => type ?? '',
  errormsg: ({ problem }) => problem ?? '',
  exitcode: ({ exitCode }) => exitCode,
  filename_effective: ({ file }) => file ?? '',
  http_code: ({ status }) => String(status).padStart(3, '0'),
  http_connect: () => '000',
  http_version: ({ version }) => version ?? '0',
  local_ip: ({ connects }) => (connects > 0 ? '127.0.0.1' : ''),
  local_port: ({ localPort }) => localPort ?? 0,
  method: ({ method }) => method,
  num_connects: ({ connects }) => connects,
  num_headers: ({ headers }) => headers.length,
  num_redirects: ({ redirects }) => redirects,
  redirect_url: ({ redirectUrl }) => redirectUrl ?? '',
  referer: ({ referer }) => referer ?? '',
  remote_ip: ({ connects, address }) => (connects > 0 ? address : ''),
  remote_port: ({ connects, port }) => (connects > 0 ? port : 0),
  response_code: ({ status }) => String(status).padStart(3, '0'),
  scheme: ({ scheme }) => scheme,
  size_download: ({ size }) => size,
  size_header: ({ headerSize }) => headerSize,
  size_request: ({ requestSize }) => requestSize,
  size_upload: ({ uploaded }) => uploaded,
  speed_download: ({ size, elapsed }) => (elapsed > 0 ? Math.round(size / elapsed) : 0),
  speed_upload: ({ uploaded, elapsed }) => (elapsed > 0 ? Math.round(uploaded / elapsed) : 0),
  ssl_verify_result: () => 0,
  time_appconnect: () => seconds(0),
  time_connect: ({ connected }) => seconds(connected),
  time_namelookup: () => seconds(0),
  time_pretransfer: ({ connected }) => seconds(connected),
  time_redirect: ({ redirected }) => seconds(redirected),
  time_starttransfer: ({ started }) => seconds(started),
  time_total: ({ elapsed }) => seconds(elapsed),
  url: ({ asked }) => asked,
  url_effective: ({ url }) => url,
  urlnum: ({ number }) => number,
};

const headerOf = ({ headers }, name) => headers.find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] ?? '';

const headersJson = ({ headers }) => {
  const grouped = {};
  for (const [name, value] of headers) (grouped[name.toLowerCase()] ??= []).push(value);
  return JSON.stringify(grouped);
};

const allJson = (facts) => {
  const values = Object.keys(VARIABLES).filter((name) => name !== 'errormsg' || facts.problem).map((name) => {
    const value = VARIABLES[name](facts);
    return [name, /^(time_|http_code|http_connect|response_code)/.test(name) ? Number(value) : value === '' ? null : value];
  });
  return JSON.stringify(Object.fromEntries(values));
};

export const writeOut = (format, facts, { put, say }) => {
  let out = put;
  const pattern = /%%|%\{([^}]*)\}|%header\{([^}]*)\}|\\([^])/g;
  let at = 0;
  for (const found of format.matchAll(pattern)) {
    out(format.slice(at, found.index));
    at = found.index + found[0].length;
    const [whole, variable, header, escape] = found;
    if (whole === '%%') out('%');
    else if (header !== undefined) out(headerOf(facts, header));
    else if (escape !== undefined) out(ESCAPES[escape] ?? whole);
    else if (variable === 'stderr') out = say;
    else if (variable === 'stdout') out = put;
    else if (variable === 'json') out(allJson(facts));
    else if (variable === 'header_json') out(headersJson(facts));
    else if (variable === 'onerror') {
      if (facts.exitCode === 0) return;
    } else if (Object.hasOwn(VARIABLES, variable)) out(String(VARIABLES[variable](facts)));
    else say(`curl: unknown --write-out variable: '${variable}'\n`);
  }
  out(format.slice(at));
};

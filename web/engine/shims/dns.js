function lookup(hostname, optionsOrCallback, callback) {
  const cb = typeof optionsOrCallback === "function" ? optionsOrCallback : callback;
  const options = typeof optionsOrCallback === "object" ? optionsOrCallback : {};
  setImmediate(() => {
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      if (options.all) {
        cb(null, [{ address: "127.0.0.1", family: 4 }]);
      } else {
        cb(null, "127.0.0.1", 4);
      }
    } else {
      if (options.all) {
        cb(null, [{ address: "0.0.0.0", family: 4 }]);
      } else {
        cb(null, "0.0.0.0", 4);
      }
    }
  });
}
function resolve(hostname, callback) {
  setImmediate(() => {
    callback(null, ["0.0.0.0"]);
  });
}
function resolve4(hostname, callback) {
  resolve(hostname, callback);
}
function resolve6(hostname, callback) {
  setImmediate(() => {
    callback(null, ["::1"]);
  });
}
function reverse(ip, callback) {
  setImmediate(() => {
    callback(null, ["localhost"]);
  });
}
function setServers(_servers) {
}
function getServers() {
  return [];
}
function setDefaultResultOrder(_order) {
}
function getDefaultResultOrder() {
  return "verbatim";
}
const promises = {
  lookup: (hostname, options) => {
    return new Promise((resolve2, reject) => {
      if (options?.all) {
        lookup(hostname, options, ((err, addresses) => {
          if (err) reject(err);
          else resolve2(addresses || []);
        }));
        return;
      }
      lookup(hostname, options || {}, (err, address, family) => {
        if (err) reject(err);
        else resolve2({ address, family });
      });
    });
  },
  resolve: (hostname) => {
    return new Promise((promiseResolve, promiseReject) => {
      resolve(hostname, (err, addresses) => {
        if (err) promiseReject(err);
        else promiseResolve(addresses || []);
      });
    });
  },
  resolve4: (hostname) => promises.resolve(hostname),
  resolve6: (hostname) => {
    return new Promise((resolve2) => {
      resolve2(["::1"]);
    });
  },
  reverse: (ip) => {
    return new Promise((resolve2) => {
      resolve2(["localhost"]);
    });
  },
  setServers: (_servers) => {
  },
  getServers: () => []
};
const ADDRCONFIG = 0;
const V4MAPPED = 0;
const ALL = 0;
var stdin_default = {
  lookup,
  resolve,
  resolve4,
  resolve6,
  reverse,
  setServers,
  getServers,
  setDefaultResultOrder,
  getDefaultResultOrder,
  promises,
  ADDRCONFIG,
  V4MAPPED,
  ALL
};
export {
  ADDRCONFIG,
  ALL,
  V4MAPPED,
  stdin_default as default,
  getDefaultResultOrder,
  getServers,
  lookup,
  promises,
  resolve,
  resolve4,
  resolve6,
  reverse,
  setDefaultResultOrder,
  setServers
};

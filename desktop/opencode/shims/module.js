import http from 'unenv:http';
import https from 'unenv:https';
import net from 'unenv:net';
import tls from 'unenv:tls';
import zlib from 'unenv:zlib';
import buffer from './buffer.js';
import crypto from './crypto.js';
import events from './events.js';
import fs from './fs.js';
import os from './os.js';
import path from './path.js';
import process from './process.js';
import stream from './stream.js';
import url from './url.js';
import util from './util.js';

const BUILTINS = { buffer, crypto, events, fs, 'fs/promises': fs.promises, http, https, net, os, path, process, stream, tls, url, util, zlib };

export const builtinModules = Object.keys(BUILTINS);
export const isBuiltin = (name) => name.startsWith('node:') || name in BUILTINS;
export const createRequire = () => {
  const require = (name) => {
    const found = BUILTINS[name.replace(/^node:/, '')];
    if (found) return found;
    throw Object.assign(new Error(`Cannot find module '${name}': the page's opencode cannot load packages at run time`), { code: 'MODULE_NOT_FOUND' });
  };
  require.resolve = (name) => {
    require(name);
    return name;
  };
  require.cache = {};
  return require;
};
export const registerHooks = () => ({ deregister() {} });
export const register = () => {};
export default { builtinModules, isBuiltin, createRequire, registerHooks, register };

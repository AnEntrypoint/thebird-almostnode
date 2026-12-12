import http, { _createClientRequest } from "./http.js";

export const { Agent, ClientRequest, IncomingMessage, METHODS, STATUS_CODES, Server, ServerResponse, createServer, getAllServers, getServer, globalAgent, setServerCloseCallback, setServerListenCallback } = http;

export const request = (urlOrOptions, optionsOrCallback, callback) => _createClientRequest(urlOrOptions, optionsOrCallback, callback, "https");

export const get = (...args) => {
  const req = request(...args);
  req.end();
  return req;
};

export default { ...http, request, get };

import { Exception, OSError, cls } from './core.js';

const WebSocketException = cls(class WebSocketException extends Exception {});
const ConnectionClosed = cls(
  class ConnectionClosed extends WebSocketException {
    __init__(rcvd = null, sent = null, rcvd_then_sent = null) {
      super.__init__(rcvd, sent, rcvd_then_sent);
      this.rcvd = rcvd;
      this.sent = sent;
    }
    __str__() {
      return this.rcvd ? `received ${this.rcvd.code} ${this.rcvd.reason}` : 'no close frame received or sent';
    }
  },
);
const ConnectionClosedOK = cls(class ConnectionClosedOK extends ConnectionClosed {});
const ConnectionClosedError = cls(class ConnectionClosedError extends ConnectionClosed {});
const InvalidHandshake = cls(class InvalidHandshake extends WebSocketException {});
const InvalidMessage = cls(class InvalidMessage extends InvalidHandshake {});
const InvalidUpgrade = cls(class InvalidUpgrade extends InvalidHandshake {});
const InvalidStatus = cls(class InvalidStatus extends InvalidHandshake {});
const InvalidURI = cls(class InvalidURI extends WebSocketException {});
export const exceptions = { WebSocketException, ConnectionClosed, ConnectionClosedOK, ConnectionClosedError, InvalidHandshake, InvalidMessage, InvalidUpgrade, InvalidStatus, InvalidURI };
export { ConnectionClosed, InvalidMessage, InvalidUpgrade, WebSocketException };
let host = null;
export const setHost = (implementation) => {
  host = implementation;
};
const need = () => {
  if (!host) throw new OSError('there is no network socket server here');
  return host;
};
export const asyncio = { serve: (...args) => need().serve(...args), connect: (...args) => need().connect(...args) };
asyncio.client = asyncio;
asyncio.server = asyncio;

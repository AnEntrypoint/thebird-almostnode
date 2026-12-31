import { OSError, cls } from './core.js';

export const AF_UNIX = 1;
export const AF_INET = 2;
export const AF_INET6 = 10;
export const SOCK_STREAM = 1;
export const error = OSError;
const unavailable = () => {
  throw new OSError('sockets are not available here');
};
export const socket = cls(
  class socket {
    constructor() {
      unavailable();
    }
    connect() {
      unavailable();
    }
    connect_ex() {
      unavailable();
    }
    listen() {
      unavailable();
    }
  },
);
export const socketpair = unavailable;
export const getaddrinfo = unavailable;
export const getfqdn = (name = '') => name || 'localhost';
export const gethostbyaddr = unavailable;
export const getnameinfo = unavailable;
export const create_connection = unavailable;

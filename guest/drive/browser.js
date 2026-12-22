import { spawn } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { json, text } from 'node:stream/consumers';

const { PATH } = process.env;
const AGAIN_MS = 2000;

export const pageFetch = (url, { method = 'GET', headers = {}, body = '', signal } = {}) => new Promise((resolve, reject) => {
  const program = spawn('page-fetch', { env: { PATH, REQUEST: JSON.stringify({ url, method, headers }) }, signal });
  const received = program.stdout.pipe(new PassThrough(), { end: false });
  let head = '';
  program.on('error', reject);
  program.on('close', (code) => {
    const error = new Error(head.trim() || 'the page did not answer');
    reject(error);
    if (code === 0) received.end();
    else received.destroy(received.listenerCount('error') ? error : undefined);
  });
  program.stdin.on('error', () => {});
  program.stdin.end(body);
  program.stderr.setEncoding('utf8').on('data', (more) => {
    head += more;
    if (!head.startsWith('{') || !head.endsWith('\n')) return;
    const { status, headers: list } = JSON.parse(head);
    resolve({ status, ok: status < 400, headers: new Map(list), body: received, text: () => text(received), json: () => json(received) });
  });
});

export const pageWatch = ({ token, since, heard }) => {
  let program;
  let again;
  let rest = '';
  const begin = () => {
    program = spawn('page-watch', { env: { PATH, TOKEN: token, SINCE: since }, stdio: ['ignore', 'pipe', 'inherit'] });
    program.on('error', (error) => console.log(`the page cannot be asked: ${error.message}`));
    program.on('close', () => (again = setTimeout(begin, AGAIN_MS)));
    program.stdout.setEncoding('utf8').on('data', (more) => {
      const lines = (rest + more).split('\n');
      rest = lines.pop();
      lines.forEach((line) => heard(JSON.parse(line)));
    });
  };
  begin();
  return () => {
    program.removeAllListeners('close');
    program.kill();
    clearTimeout(again);
  };
};

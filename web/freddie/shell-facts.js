export const STATE_NOTE = 'Each call starts a fresh bash in the session directory: cwd, shell variables, exported env, functions and aliases do not carry over; files, installed packages and running servers do.';

export const SHELL_FACTS = [
  'The bash tool and the file tools work on a real Linux machine of their own that runs in this browser page: Debian on arm64, with node, npm, python3, pip, git, curl, gcc and make installed and `sudo` without a password (`sudo apt-get install -y <package>`). Programs start several times slower than on a native machine.',
  'A killed job, a timed-out call and an interrupted call stop every program they started. Start a server that must stay with its output in a file: `node server.js > /tmp/server.log 2>&1 &`. The browser of the user reaches it at `/__thebird/port/<port>/` of this page, not at localhost.',
  'Unless a network relay is set, HTTP and HTTPS leave the machine through the page, which reaches only sites that let browsers read them (npm, PyPI, the Debian packages and raw files on GitHub do); another host answers 502 with the reason.',
].join('\n');

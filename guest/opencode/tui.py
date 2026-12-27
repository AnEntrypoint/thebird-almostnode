#!/usr/bin/python3 -IS
import fcntl
import json
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import termios
import threading
import time

BUILD = '/opt/thebird/opencode-tui/tui.json'
PATCH = '/opt/thebird/opencode-tui/opencode.patch.zst'
KEPT = os.path.expanduser('~/.local/share/agents/opencode-tui')
AGAIN_SECONDS = 2


def patched(parts, work, part):
    base = os.path.join(work, 'base')
    with open(base, 'wb') as joined:
        for package, member in parts:
            fetched = subprocess.Popen(['npm-package', package], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE)
            unpacked = subprocess.run(['tar', '-xOf', '-', member], stdin=fetched.stdout, stdout=joined).returncode
            fetched.stdout.close()
            if fetched.wait() or unpacked:
                return False
    return not subprocess.run(['zstd', '-dqf', '--long=31', f'--patch-from={base}', PATCH, '-o', part]).returncode


def program(build):
    name = build['sha256'][:16]
    folder = os.path.join(KEPT, name)
    path = os.path.join(folder, 'opencode')
    if os.path.exists(path):
        return path
    os.makedirs(folder, exist_ok=True)
    lock = os.open(KEPT, os.O_RDONLY)
    fcntl.flock(lock, fcntl.LOCK_EX)
    try:
        if os.path.exists(path):
            return path
        for other in os.listdir(KEPT):
            if other != name:
                shutil.rmtree(os.path.join(KEPT, other), ignore_errors=True)
        if shutil.disk_usage(folder).free < build['needs']:
            sys.exit(f"opencode: its screen needs {build['needs'] >> 20} MB of free disk")
        print(f"opencode: downloading its screen once, {build['download'] >> 20} MB", file=sys.stderr, flush=True)
        with tempfile.TemporaryDirectory(dir=folder) as work:
            part = os.path.join(work, 'opencode')
            if not patched(build['base'], work, part) or os.path.getsize(part) != build['size']:
                sys.exit('opencode: the download did not finish; run opencode again, or `opencode chat` without it')
            os.chmod(part, 0o755)
            os.replace(part, path)
        return path
    finally:
        os.close(lock)


def still():
    folder = os.path.join(os.environ.get('XDG_CONFIG_HOME') or os.path.expanduser('~/.config'), 'opencode')
    if not any(os.path.exists(os.path.join(folder, name)) for name in ('cli.json', 'tui.json')):
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, 'cli.json'), 'w') as file:
            file.write('{ "animations": false }\n')


def pipe(source, sink):
    try:
        while data := source.recv(65536):
            sink.sendall(data)
    except OSError:
        pass
    try:
        sink.shutdown(socket.SHUT_WR)
    except OSError:
        pass


def relay(local, port):
    with local, socket.socket(socket.AF_VSOCK, socket.SOCK_STREAM) as remote:
        if port is None or remote.connect_ex((socket.VMADDR_CID_HOST, port)):
            return
        local.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        back = threading.Thread(target=pipe, args=(remote, local), daemon=True)
        back.start()
        pipe(local, remote)
        back.join()


def forward(listener, server):
    while True:
        local, _ = listener.accept()
        threading.Thread(target=relay, args=(local, server.port), daemon=True).start()


class Server:
    def __init__(self):
        self.password = secrets.token_hex(24)
        self.left = threading.Event()
        self.port = None
        self.attach(None)

    def attach(self, errors):
        self.command = subprocess.Popen(['opencode-page', '__attach'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=errors)
        try:
            self.command.stdin.write(f'{self.password}\n'.encode())
            self.command.stdin.flush()
        except BrokenPipeError:
            pass

    def answered(self):
        line = self.command.stdout.readline()
        self.port = int(line) if line else None
        return self.port is not None

    def keep(self):
        while not self.left.is_set():
            self.command.wait()
            if not self.left.wait(AGAIN_SECONDS):
                self.attach(subprocess.DEVNULL)
                self.answered()

    def leave(self):
        self.left.set()
        try:
            self.command.stdin.close()
        except BrokenPipeError:
            pass
        self.command.wait()


def main():
    with open(BUILD) as file:
        build = json.load(file)
    server = Server()
    path = program(build)
    still()
    if not server.answered():
        sys.exit(server.command.wait() or 1)
    threading.Thread(target=server.keep, daemon=True).start()
    listener = socket.create_server(('127.0.0.1', 0), backlog=64)
    threading.Thread(target=forward, args=(listener, server), daemon=True).start()
    environment = {'COLORTERM': 'truecolor', **os.environ, 'OPENCODE_PASSWORD': server.password}
    screen = termios.tcgetattr(0)
    for number in (signal.SIGINT, signal.SIGQUIT):
        signal.signal(number, lambda *_: None)
    try:
        ended = subprocess.run([path, '--server', f'http://127.0.0.1:{listener.getsockname()[1]}', *sys.argv[1:]], env=environment).returncode
    finally:
        termios.tcsetattr(0, termios.TCSADRAIN, screen)
        server.leave()
    sys.exit(ended if ended >= 0 else 128 - ended)


main()

export const BRIDGE = `import asyncio
import json
import os
from types import SimpleNamespace
from urllib.parse import urlsplit

from websockets.exceptions import ConnectionClosed

from freefall.commands import parse_line
from freefall.config import load_config
from freefall.providers import _http
from freefall.server import Hub

KEY_ENV = {'openrouter': 'OPENROUTER_API_KEY', 'anthropic': 'ANTHROPIC_API_KEY', 'openai': 'OPENAI_API_KEY', 'openai-compatible': 'OPENAI_COMPATIBLE_API_KEY'}

_pooled_client = _http.client


def _page_client(base_url=''):
    client = _pooled_client(base_url)
    client.headers.pop('user-agent', None)
    if urlsplit(base_url).hostname == 'api.anthropic.com':
        client.headers['anthropic-dangerous-direct-browser-access'] = 'true'
    return client


_http.client = _page_client


def _vendor(base, protocol):
    host = urlsplit(base).hostname or ''
    if host == 'openrouter.ai':
        return 'openrouter'
    if protocol == 'anthropic-messages' or host == 'api.anthropic.com':
        return 'anthropic'
    if host == 'api.openai.com':
        return 'openai'
    return 'openai-compatible'


def _config(model):
    base = (model.get('baseUrl') or '').rstrip('/').removesuffix('/chat/completions').removesuffix('/messages')
    name = model.get('model') or ''
    if model.get('provider') == 'fake:demo':
        return load_config(overrides={'provider': 'fake:demo', 'decider': 'local'})
    if not base or not name or name == 'auto':
        return load_config(overrides={'decider': 'local'})
    vendor = _vendor(base, model.get('protocol'))
    if model.get('apiKey'):
        os.environ[KEY_ENV[vendor]] = model['apiKey']
    else:
        os.environ.pop(KEY_ENV[vendor], None)
    config = load_config(overrides={'provider': vendor + ':' + name, 'decider': 'structured:' + vendor + ':' + name})
    config.base_urls[vendor] = base
    return config


class _Named:
    def __init__(self, element):
        self.table = element.get('table')
        self.number = element.get('n')

    def get(self, n):
        return {'n': n} if n == self.number else None


def _enrich(text):
    if '"computer.commands"' not in text:
        return text
    event = json.loads(text)
    if event.get('type') != 'computer.commands':
        return text
    for command in event['data']['cmds']:
        element = command.get('element')
        parsed = parse_line(command['line'], elements=_Named(element) if element else None)
        if hasattr(parsed, 'verb'):
            command['verb'] = parsed.verb
            command['args'] = {k: v for k, v in parsed.args.items() if k not in ('element', 'table')}
        else:
            command['rejected'] = getattr(parsed, 'reason', 'not a command line')
    return json.dumps(event)


class _Socket:
    def __init__(self, deliver, closed):
        self.request = SimpleNamespace(path='/v1/session')
        self.inbox = asyncio.Queue()
        self.deliver = deliver
        self.closed = closed
        self.open = True

    def push(self, item):
        if not isinstance(item, str):
            item = bytes(item.to_py() if hasattr(item, 'to_py') else item)
        self.inbox.put_nowait(item)

    def end(self):
        self.inbox.put_nowait(None)

    async def drained(self):
        while self.open and not self.inbox.empty():
            await asyncio.sleep(0)

    async def recv(self):
        item = await self.inbox.get()
        if item is None:
            raise ConnectionClosed(None, None)
        return item

    async def __aiter__(self):
        while (item := await self.inbox.get()) is not None:
            yield item

    async def send(self, data):
        if self.open and isinstance(data, str):
            self.deliver(_enrich(data))

    async def close(self, code=1000, reason=''):
        if self.open:
            self.open = False
            self.closed(reason)
        self.end()


class _Reader:
    def __init__(self, line):
        self.line = line

    async def readline(self):
        return self.line


class _Writer:
    def __init__(self):
        self.data = b''

    def write(self, data):
        self.data += data

    async def drain(self):
        pass

    def close(self):
        pass


hub = None
current = None
tasks = set()


def configure(model_json):
    global hub
    config = _config(json.loads(model_json))
    config.drive_allowed = True
    if hub is None:
        hub = Hub(config)
    else:
        hub.cfg = config


def connect(deliver, closed):
    global current
    disconnect()
    current = _Socket(deliver, closed)
    task = asyncio.ensure_future(hub.websocket(current))
    tasks.add(task)
    task.add_done_callback(tasks.discard)


def receive(item):
    if current is not None:
        current.push(item)


def disconnect():
    global current
    if current is not None:
        current.open = False
        current.end()
        current = None


async def control(request_json):
    if current is not None:
        await current.drained()
    writer = _Writer()
    line = json.dumps({**json.loads(request_json), 'token': hub.control_token}).encode() + b'\\n'
    await hub.control(_Reader(line), writer)
    return writer.data.decode()
`;

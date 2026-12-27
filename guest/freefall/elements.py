import json
import os
import socket
import struct
import sys

ROLES = {
    'button': 'button', 'push button': 'button', 'toggle button': 'button', 'check box': 'checkbox', 'radio button': 'radio',
    'menu': 'menuitem', 'menu item': 'menuitem', 'check menu item': 'menuitem', 'radio menu item': 'menuitem', 'page tab': 'tab',
    'link': 'link', 'combo box': 'combobox', 'slider': 'slider', 'spin button': 'slider', 'table cell': 'cell', 'icon': 'cell',
    'list item': 'row', 'table row': 'row', 'tree item': 'row', 'text': 'field', 'entry': 'field', 'password text': 'password', 'terminal': 'terminal',
}
UNNAMED = {'field', 'password', 'terminal'}
DIALOGS = {'dialog', 'alert', 'file chooser'}
MENUS = {'menu', 'popup menu'}
CLIPPING = {'scroll pane', 'viewport'}
SENSITIVE, SHOWING, MOST, PATIENCE, AT_ONCE = 24, 25, 1500, 4, 256
TOP = '/org/a11y/atspi/accessible/root'
U = struct.Struct('<I')


def pad(data, size):
    return data + bytes(-len(data) % size)


def string(value):
    data = value.encode()
    return U.pack(len(data)) + data + b'\0'


def text_at(body, at):
    end = at + 4 + U.unpack_from(body, at)[0]
    return body[at + 4:end].decode('utf-8', 'replace'), end + 1


def text(body):
    return text_at(body, 0)[0]


def children(body):
    at, end, found = 8, 8 + U.unpack_from(body)[0], []
    while at < end:
        owner, at = text_at(body, at + -at % 8)
        path, at = text_at(body, at + -at % 4)
        found.append((owner, path))
    return found


def call(interface, method, decode, signature='', body=b''):
    return interface, method, signature, body, decode


def told(name):
    return call('org.freedesktop.DBus.Properties', 'Get', lambda body: text_at(body, 4)[0], 'ss', pad(string('org.a11y.atspi.Accessible'), 4) + string(name))


STATE = call('org.a11y.atspi.Accessible', 'GetState', lambda body: U.unpack_from(body, 4)[0])
ROLE = call('org.a11y.atspi.Accessible', 'GetRole', lambda body: U.unpack_from(body)[0])
ROLE_NAME = call('org.a11y.atspi.Accessible', 'GetRoleName', text)
CHILDREN = call('org.a11y.atspi.Accessible', 'GetChildren', children)
NAME, HINT = told('Name'), told('Description')
TEXT = call('org.a11y.atspi.Text', 'GetText', text, 'ii', struct.pack('<ii', 0, -1))
BOX = call('org.a11y.atspi.Component', 'GetExtents', lambda body: struct.unpack_from('<4i', body), 'u', U.pack(1))
ADDRESS = call('org.a11y.atspi.Application', 'GetApplicationBusAddress', text)
HELLO = call('org.freedesktop.DBus', 'Hello', text)


class Link:
    def __init__(self, address):
        found = dict(part.split('=', 1) for part in address.split(':', 1)[1].split(','))
        self.socket = socket.socket(socket.AF_UNIX)
        self.socket.settimeout(PATIENCE)
        self.socket.connect(found.get('path') or '\0' + found['abstract'])
        self.socket.sendall(b'\0AUTH EXTERNAL ' + str(os.getuid()).encode().hex().encode() + b'\r\n')
        if not self.socket.recv(4096).startswith(b'OK'):
            raise OSError('not let in')
        self.socket.sendall(b'BEGIN\r\n')
        self.serial, self.held, self.made = 0, bytearray(), {}

    def message(self, destination, path, asked):
        interface, method, signature, body, _ = asked
        if (key := (destination, path, method, body)) not in self.made:
            fields = b''
            for code, kind, value in ((1, 'o', path), (2, 's', interface), (3, 's', method), (6, 's', destination), (8, 'g', signature)):
                if value:
                    typed = bytes((len(value),)) + value.encode() + b'\0' if kind == 'g' else string(value)
                    fields = pad(fields, 8) + bytes((code, 1, ord(kind), 0)) + typed
            self.made[key] = pad(struct.pack('<4sIII', b'l\1\0\1', len(body), 0, len(fields)) + fields, 8) + body
        return self.made[key]

    def take(self):
        while True:
            if len(self.held) >= 16:
                length, fields = U.unpack_from(self.held, 4)[0], U.unpack_from(self.held, 12)[0]
                start = 16 + fields + -fields % 8
                if len(self.held) >= start + length:
                    break
            if not (more := self.socket.recv(65536)):
                raise OSError('closed')
            self.held += more
        head, body = bytes(self.held[:16 + fields]), bytes(self.held[start:start + length])
        del self.held[:start + length]
        at, serial = 16, 0
        while at < len(head):
            at += -at % 8
            code, kind = head[at], head[at + 2]
            at += 4
            if kind == ord('u'):
                if code == 5:
                    serial = U.unpack_from(head, at)[0]
                at += 4
            elif kind == ord('g'):
                at += 2 + head[at]
            else:
                at += 5 + U.unpack_from(head, at)[0]
        return head[1], serial, body

    def ask(self, destination, calls, needed=True):
        replies = []
        for start in range(0, len(calls), AT_ONCE):
            batch, first, out = calls[start:start + AT_ONCE], self.serial + 1, []
            for path, asked in batch:
                self.serial += 1
                message = self.message(destination, path, asked)
                out.append(message[:8] + U.pack(self.serial) + message[12:])
            self.socket.sendall(b''.join(out))
            found, left = [None] * len(batch), len(batch)
            while left:
                kind, serial, body = self.take()
                if kind in (2, 3) and first <= serial <= self.serial:
                    left -= 1
                    if kind == 2:
                        found[serial - first] = batch[serial - first][1][4](body)
            replies += found
        if needed and None in replies:
            raise LookupError(f'{replies.count(None)} of {len(replies)} calls')
        return replies


main = Link(os.environ.get('AT_SPI_BUS_ADDRESS', 'unix:path=/run/thebird/at-spi'))
main.ask('org.freedesktop.DBus', [('/org/freedesktop/DBus', HELLO)])
role_names, direct = {}, {}


def reach(name):
    if name not in direct:
        try:
            direct[name] = Link(main.ask(name, [(TOP, ADDRESS)])[0]), None
        except TimeoutError:
            raise
        except (LookupError, OSError):
            return main, name
    return direct[name]


def read(app, roots):
    link, destination = app
    nodes, level = {}, roots
    while level:
        states = link.ask(destination, [(path, STATE) for path in level])
        shown = [(path, state) for path, state in zip(level, states) if state >> SHOWING & 1]
        basics = iter(link.ask(destination, [(path, asked) for path, _ in shown for asked in (ROLE, CHILDREN)]))
        seen = [(path, state, role, below) for (path, state), role, below in zip(shown, basics, basics)]
        new = {role: path for path, _, role, _ in seen if role not in role_names}
        role_names.update(zip(new, link.ask(destination, [(path, ROLE_NAME) for path in new.values()])))
        wanted = []
        for path, state, number, below in seen:
            role = role_names[number]
            kind = ROLES.get(role)
            nodes[path] = node = {'role': role, 'states': state, 'children': [child for _, child in below]}
            if kind or role in DIALOGS or role == 'label':
                wanted.append((node, 'name', (path, NAME)))
            if kind:
                wanted.append((node, 'hint', (path, HINT)))
            if kind or role in CLIPPING:
                wanted.append((node, 'box', (path, BOX)))
        for (node, key, _), reply in zip(wanted, link.ask(destination, [asked for _, _, asked in wanted])):
            node[key] = reply
        mute = [(path, nodes[path]) for path in level if path in nodes and nodes[path]['role'] == 'icon' and not nodes[path]['name']]
        for (_, node), reply in zip(mute, link.ask(destination, [(path, TEXT) for path, _ in mute], needed=False)):
            node['name'] = reply or ''
        below = [child for path in level if path in nodes for child in nodes[path]['children'] if child not in nodes]
        level = below[:max(0, MOST - len(nodes))]
    return nodes


def words(text):
    return ' '.join(text.split())[:200]


def said(nodes, path, found):
    for child in nodes[path]['children']:
        if node := nodes.get(child):
            if node['role'] == 'label':
                found.append(node['name'])
            said(nodes, child, found)
    return found


def corners(box):
    x, y, w, h = box
    return (x, y, x + w, y + h)


def walk(nodes, path, ancestry, context, clip, group, groups):
    node = nodes.get(path)
    if not node:
        return
    role = node['role']
    if role in DIALOGS:
        context = {'dialog': words(' '.join(said(nodes, path, [node['name']]))), 'layer': 'dialog'}
    kind = ROLES.get(role)
    if kind:
        left, top, right, bottom = corners(node['box'])
        if clip:
            left, top, right, bottom = max(left, clip[0]), max(top, clip[1]), min(right, clip[2]), min(bottom, clip[3])
        if right > left and bottom > top:
            name, hint = words(node['name']), words(node['hint'])
            row = {'role': kind, 'x': left, 'y': top, 'w': right - left, 'h': bottom - top, 'path': ancestry, **context}
            if name and kind != 'password':
                row['title'] = name
            if hint and kind != 'password':
                row['help'] = hint
            if not node['states'] >> SENSITIVE & 1:
                row['enabled'] = False
            if not (name or hint or kind in UNNAMED):
                row['hole'] = True
            group.append(row)
    if role in CLIPPING:
        clip = corners(node['box'])
    if role in MENUS and any(child in nodes for child in node['children']):
        group, context, clip = [], {**context, 'layer': 'menu'}, None
        groups.append(group)
    for at, child in enumerate(node['children']):
        walk(nodes, child, (*ancestry, at), context, clip, group, groups)


def apart(rows):
    def overlap(a, b):
        return a['x'] < b['x'] + b['w'] and b['x'] < a['x'] + a['w'] and a['y'] < b['y'] + b['h'] and b['y'] < a['y'] + a['h']

    def inside(a, b):
        return a['path'][:len(b['path'])] == b['path']

    def crossed(a):
        return any(overlap(a, b) and not inside(a, b) and ('hole' in b or not inside(b, a)) for b in rows if a is not b)

    return [{k: v for k, v in row.items() if k != 'path'} for row in rows if 'hole' not in row and not crossed(row)]


def tops():
    out = []
    names = [name for name, _ in main.ask('org.a11y.atspi.Registry', [(TOP, CHILDREN)])[0]]
    for gone in direct.keys() - set(names):
        del direct[gone]
    for name in names:
        try:
            link, destination = app = reach(name)
            roots = [child for owner, child in link.ask(destination, [(TOP, CHILDREN)])[0] if owner == name]
            nodes = read(app, roots)
            shown = [top for top in roots if top in nodes]
            details = iter(link.ask(destination, [(top, asked) for top in shown for asked in (BOX, NAME)]))
            for top, box, title in zip(shown, details, details):
                groups = [[]]
                walk(nodes, top, (), {}, None, groups[0], groups)
                out.append({'title': title, 'w': box[2], 'h': box[3], 'elements': apart(groups[0])})
                for rows in filter(None, map(apart, groups[1:])):
                    out.append({'popup': True, 'w': max(row['x'] + row['w'] for row in rows), 'h': max(row['y'] + row['h'] for row in rows), 'elements': rows})
        except (LookupError, OSError) as error:
            direct.pop(name, None)
            print(f'an application did not answer: {error}', file=sys.stderr)
    return out


for _ in sys.stdin:
    print(json.dumps(tops()), flush=True)
